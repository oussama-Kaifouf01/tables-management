export interface GeocodedDeliveryAddress {
  formattedAddress: string;
  street: string;
  number: string | null;
  town: string;
  postalCode: string | null;
  latitude: number;
  longitude: number;
}

let lastNominatimRequestAt = 0;

function firstString(...values: unknown[]): string {
  return values.map((value) => String(value ?? '').trim()).find(Boolean) ?? '';
}

function normalize(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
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

function normalizeGoogleResult(result: any): GeocodedDeliveryAddress | null {
  const location = result?.geometry?.location;
  const latitude = Number(location?.lat);
  const longitude = Number(location?.lng);
  const parts = googleAddressComponents(result?.address_components);
  const formattedAddress = String(result?.formatted_address ?? '').trim();
  if (!formattedAddress || !parts.street || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { formattedAddress, ...parts, latitude, longitude };
}

async function geocodeWithGoogle(args: {
  street: string;
  number: string;
  town: string;
  restaurant: any;
  apiKey: string;
}): Promise<GeocodedDeliveryAddress[]> {
  const params = new URLSearchParams({
    address: `${args.number} ${args.street}, ${args.town}, Italy`,
    components: 'country:IT',
    language: 'it',
    region: 'it',
    key: args.apiKey,
  });
  const origin = args.restaurant?.address;
  const latitude = Number(origin?.latitude);
  const longitude = Number(origin?.longitude);
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    params.set('bounds', `${latitude - 0.75},${longitude - 0.75}|${latitude + 0.75},${longitude + 0.75}`);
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
    .map(normalizeGoogleResult)
    .filter((result: GeocodedDeliveryAddress | null): result is GeocodedDeliveryAddress => result != null)
    .slice(0, 5);
}

function normalizeNominatimResult(result: any): GeocodedDeliveryAddress | null {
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
  };
}

async function geocodeWithOpenStreetMap(args: { street: string; number: string; town: string }): Promise<GeocodedDeliveryAddress[]> {
  const waitMs = Math.max(0, 1000 - (Date.now() - lastNominatimRequestAt));
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  lastNominatimRequestAt = Date.now();

  const params = new URLSearchParams({
    street: `${args.number} ${args.street}`,
    city: args.town,
    country: 'Italy',
    countrycodes: 'it',
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    'accept-language': 'it',
  });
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
    .map(normalizeNominatimResult)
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
  const results = apiKey
    ? await geocodeWithGoogle({ ...args, apiKey })
    : await geocodeWithOpenStreetMap(args);

  const wantedStreet = normalize(args.street);
  const wantedNumber = normalize(args.number);
  return results.sort((a, b) => {
    const aStreet = normalize(a.street).includes(wantedStreet) || wantedStreet.includes(normalize(a.street));
    const bStreet = normalize(b.street).includes(wantedStreet) || wantedStreet.includes(normalize(b.street));
    const aNumber = !a.number || normalize(a.number) === wantedNumber;
    const bNumber = !b.number || normalize(b.number) === wantedNumber;
    return Number(bStreet) + Number(bNumber) - Number(aStreet) - Number(aNumber);
  });
}
