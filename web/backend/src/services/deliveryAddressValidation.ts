export interface GeocodedDeliveryAddress {
  formattedAddress: string;
  street: string;
  number: string | null;
  town: string;
  postalCode: string | null;
  latitude: number;
  longitude: number;
  /** Locality used for the successful lookup (the spoken town or restaurant comune). */
  searchTown: string;
}

let lastNominatimRequestAt = 0;

function firstString(...values: unknown[]): string {
  return values.map((value) => String(value ?? '').trim()).find(Boolean) ?? '';
}

function normalize(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function restaurantArea(restaurant: any) {
  const address = restaurant?.address ?? {};
  return {
    comune: firstString(address.city, address.town),
    province: firstString(address.province, address.county, address.state),
    postalCode: firstString(address.postalCode, address.postcode),
    latitude: Number(address.latitude),
    longitude: Number(address.longitude),
  };
}

function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const toRadians = (value: number) => value * Math.PI / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function googleAddressComponents(components: any[] = []) {
  const values = new Map<string, string>();
  for (const component of components) {
    const name = String(component?.long_name ?? '').trim();
    for (const type of Array.isArray(component?.types) ? component.types : []) {
      if (name && !values.has(type)) values.set(type, name);
    }
  }
  return {
    street: firstString(values.get('route')),
    number: firstString(values.get('street_number')) || null,
    town: firstString(
      values.get('locality'),
      values.get('postal_town'),
      values.get('administrative_area_level_3'),
      values.get('sublocality_level_1'),
    ),
    postalCode: firstString(values.get('postal_code')) || null,
  };
}

function normalizeGoogleResult(result: any, searchTown: string): GeocodedDeliveryAddress | null {
  const location = result?.geometry?.location;
  const latitude = Number(location?.lat);
  const longitude = Number(location?.lng);
  const parts = googleAddressComponents(result?.address_components);
  const formattedAddress = String(result?.formatted_address ?? '').trim();
  if (!formattedAddress || !parts.street || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { formattedAddress, ...parts, latitude, longitude, searchTown };
}

async function geocodeWithGoogle(args: {
  street: string;
  number: string;
  town: string;
  restaurant: any;
  apiKey: string;
  omitNumber?: boolean;
}): Promise<GeocodedDeliveryAddress[]> {
  const area = restaurantArea(args.restaurant);
  const locality = [args.town, area.province, area.postalCode].filter(Boolean).join(', ');
  const params = new URLSearchParams({
    address: `${args.omitNumber ? '' : `${args.number} `}${args.street}, ${locality}, Italy`,
    components: 'country:IT',
    language: 'it',
    region: 'it',
    key: args.apiKey,
  });
  const latitude = area.latitude;
  const longitude = area.longitude;
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    params.set('bounds', `${latitude - 0.3},${longitude - 0.3}|${latitude + 0.3},${longitude + 0.3}`);
  }

  const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Address validation service is unavailable.');
  const payload = await response.json() as any;
  if (!['OK', 'ZERO_RESULTS'].includes(String(payload?.status ?? ''))) {
    throw new Error('Address validation service is unavailable.');
  }
  return (Array.isArray(payload?.results) ? payload.results : [])
    .filter((result: any) => {
      const types = Array.isArray(result?.types) ? result.types : [];
      return types.some((type: string) => ['street_address', 'premise', 'route'].includes(type));
    })
    .map((result: any) => normalizeGoogleResult(result, args.town))
    .filter((result: GeocodedDeliveryAddress | null): result is GeocodedDeliveryAddress => result != null)
    .slice(0, 5);
}

function normalizeNominatimResult(result: any, searchTown: string): GeocodedDeliveryAddress | null {
  const address = result?.address ?? {};
  const latitude = Number(result?.lat);
  const longitude = Number(result?.lon);
  const street = firstString(address.road, address.pedestrian, address.residential, address.footway);
  const town = firstString(address.city, address.town, address.village, address.municipality, address.hamlet, address.suburb);
  const formattedAddress = String(result?.display_name ?? '').trim();
  if (!formattedAddress || !street || !town || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    formattedAddress,
    street,
    number: firstString(address.house_number) || null,
    town,
    postalCode: firstString(address.postcode) || null,
    latitude,
    longitude,
    searchTown,
  };
}

async function geocodeWithOpenStreetMap(args: {
  street: string;
  number: string;
  town: string;
  restaurant: any;
  omitNumber?: boolean;
}): Promise<GeocodedDeliveryAddress[]> {
  const waitMs = Math.max(0, 1000 - (Date.now() - lastNominatimRequestAt));
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  lastNominatimRequestAt = Date.now();

  const area = restaurantArea(args.restaurant);
  const params = new URLSearchParams({
    street: `${args.omitNumber ? '' : `${args.number} `}${args.street}`,
    city: args.town,
    country: 'Italy',
    countrycodes: 'it',
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    'accept-language': 'it',
  });
  if (Number.isFinite(area.latitude) && Number.isFinite(area.longitude)) {
    // Nominatim's viewbox order is left,top,right,bottom. bounded=1 prevents
    // same-named streets elsewhere in Italy from becoming suggestions.
    params.set('viewbox', `${area.longitude - 0.3},${area.latitude + 0.3},${area.longitude + 0.3},${area.latitude - 0.3}`);
    params.set('bounded', '1');
  }
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      'User-Agent': 'OrdevoDeliveryAddressValidation/1.0',
      'Accept-Language': 'it',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Address validation service is unavailable.');
  const payload = await response.json() as any;
  return (Array.isArray(payload) ? payload : [])
    .map((result: any) => normalizeNominatimResult(result, args.town))
    .filter((result: GeocodedDeliveryAddress | null): result is GeocodedDeliveryAddress => result != null)
    .slice(0, 5);
}

export async function geocodeDeliveryAddress(args: {
  street: string;
  number: string;
  town: string;
  restaurant: any;
}): Promise<GeocodedDeliveryAddress[]> {
  const apiKey = String(process.env.GOOGLE_MAPS_API_KEY ?? process.env.GOOGLE_GEOCODING_API_KEY ?? '').trim();
  const area = restaurantArea(args.restaurant);
  const towns = [args.town];
  if (area.comune && normalize(area.comune) !== normalize(args.town)) towns.push(area.comune);

  const results: GeocodedDeliveryAddress[] = [];
  for (const town of towns) {
    let lookup = apiKey
      ? await geocodeWithGoogle({ ...args, town, apiKey })
      : await geocodeWithOpenStreetMap({ ...args, town });
    results.push(...lookup);
    const hasWantedStreet = () => lookup.some((result) => normalize(result.street) === normalize(args.street));

    // Many local roads have no civic-number data. Retry the same requested
    // town at street precision before falling back to the restaurant comune.
    if (!hasWantedStreet()) {
      const streetLookup = apiKey
        ? await geocodeWithGoogle({ ...args, town, apiKey, omitNumber: true })
        : await geocodeWithOpenStreetMap({ ...args, town, omitNumber: true });
      lookup = [...lookup, ...streetLookup];
      results.push(...streetLookup);
    }
    if (hasWantedStreet()) break;
  }

  const wantedStreet = normalize(args.street);
  const wantedNumber = normalize(args.number);
  const wantedTown = normalize(args.town);
  const origin = Number.isFinite(area.latitude) && Number.isFinite(area.longitude)
    ? { latitude: area.latitude, longitude: area.longitude }
    : null;
  const unique = [...new Map(results.map((result) => [
    `${normalize(result.formattedAddress)}:${result.latitude.toFixed(5)}:${result.longitude.toFixed(5)}`,
    result,
  ])).values()];
  return unique
    .filter((result) => !origin || distanceKm(origin, result) <= 50)
    .sort((a, b) => {
    const aStreet = normalize(a.street).includes(wantedStreet) || wantedStreet.includes(normalize(a.street));
    const bStreet = normalize(b.street).includes(wantedStreet) || wantedStreet.includes(normalize(b.street));
    const aNumber = a.number != null && normalize(a.number) === wantedNumber;
    const bNumber = b.number != null && normalize(b.number) === wantedNumber;
    const aTown = normalize(a.town) === wantedTown;
    const bTown = normalize(b.town) === wantedTown;
    // Locality outranks civic-number precision: never silently replace a
    // requested Pomezia address with the same street and number in Ardea.
    const score = Number(bStreet) * 8 + Number(bTown) * 4 + Number(bNumber) * 2
      - Number(aStreet) * 8 - Number(aTown) * 4 - Number(aNumber) * 2;
    if (score) return score;
    return origin ? distanceKm(origin, a) - distanceKm(origin, b) : 0;
  }).slice(0, 5);
}
