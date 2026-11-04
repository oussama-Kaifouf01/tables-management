export interface DeliveryZonePoint {
  latitude: number;
  longitude: number;
}

export interface DeliveryZone {
  town: string;
  aliases: string[];
  postalCodes: string[];
  deliveryFee: number | null;
  minimumOrder: number | null;
  center?: DeliveryZonePoint | null;
  radiusKm?: number | null;
  polygon?: DeliveryZonePoint[];
}

const DA_SANDO_DELIVERY_ZONES: DeliveryZone[] = [
  { town: 'Credaro', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 10 },
  { town: 'Villongo', aliases: ['San Filastro', "Sant'Alessandro"], postalCodes: [], deliveryFee: null, minimumOrder: 10 },
  { town: 'Gandosso Basso', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 15 },
  { town: 'Castelli Calepio', aliases: ['Tagliuno', 'Cividino', 'Quintano'], postalCodes: [], deliveryFee: null, minimumOrder: 15 },
  { town: 'Sarnico', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 20 },
  { town: 'Viadanica', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 20 },
  { town: 'Adrara San Martino', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 20 },
  { town: 'Capriolo', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: 20 },
  { town: 'Gandosso Alto', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Adrara San Rocco', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Foresto Sparso', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Paratico', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Telgate', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Grumello del Monte', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Bolgare', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
  { town: 'Predore', aliases: [], postalCodes: [], deliveryFee: null, minimumOrder: null },
];

const LAMALFITANA_DELIVERY_ZONES: DeliveryZone[] = [
  { town: 'Poncarale', aliases: ['Polcraine'], postalCodes: [], deliveryFee: 1.5, minimumOrder: null },
  { town: 'Montirone', aliases: [], postalCodes: [], deliveryFee: 2.5, minimumOrder: null },
  { town: 'Flero', aliases: [], postalCodes: [], deliveryFee: 2.5, minimumOrder: null },
  { town: 'Bagnolo Mella', aliases: [], postalCodes: [], deliveryFee: 2.5, minimumOrder: null },
  { town: 'Borgosatollo', aliases: [], postalCodes: [], deliveryFee: 2.5, minimumOrder: null },
  { town: 'Capriano del Colle', aliases: ['Carriano del Colle'], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Fenili Belasi', aliases: [], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'San Zeno Naviglio', aliases: [], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Villaggio Sereno', aliases: ['Villaggio Sereno Brescia'], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Castel Mella', aliases: [], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Fornaci', aliases: ['Formaci', 'Fornaci Brescia'], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Azzano Mella', aliases: [], postalCodes: [], deliveryFee: 3, minimumOrder: null },
  { town: 'Folzano', aliases: ['Folzano Brescia'], postalCodes: [], deliveryFee: 3, minimumOrder: null },
];

function optionalMoney(value: unknown): number | null {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((entry) => String(entry ?? '').trim()).filter(Boolean)));
}

function validPoint(value: any): DeliveryZonePoint | null {
  const latitude = Number(value?.latitude ?? value?.lat);
  const longitude = Number(value?.longitude ?? value?.lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function normalizeZone(zone: any): DeliveryZone | null {
  const town = String(zone?.town ?? zone?.name ?? '').trim();
  if (!town) return null;
  const center = validPoint(zone?.center);
  const polygon = Array.isArray(zone?.polygon)
    ? zone.polygon.map(validPoint).filter((point: DeliveryZonePoint | null): point is DeliveryZonePoint => point != null)
    : [];
  const radiusKm = optionalMoney(zone?.radiusKm);
  const minimumOrder = optionalMoney(zone?.minimumOrder);
  return {
    town,
    aliases: stringList(zone?.aliases),
    postalCodes: stringList(zone?.postalCodes ?? zone?.postcodes),
    deliveryFee: optionalMoney(zone?.deliveryFee ?? zone?.fee),
    minimumOrder,
    ...(center ? { center } : {}),
    ...(radiusKm != null ? { radiusKm } : {}),
    ...(polygon.length >= 3 ? { polygon } : {}),
  };
}

export function getDeliveryZones(restaurant: any): DeliveryZone[] {
  if (Array.isArray(restaurant?.deliveryZones)) {
    return restaurant.deliveryZones.map(normalizeZone).filter((zone: DeliveryZone | null): zone is DeliveryZone => zone != null);
  }

  const slug = String(restaurant?.slug ?? '').trim().toLowerCase();
  const defaults = slug === 'da-sando'
    ? DA_SANDO_DELIVERY_ZONES
    : slug === 'lamalfitana'
      ? LAMALFITANA_DELIVERY_ZONES
      : [];
  return defaults.map((zone) => ({ ...zone, aliases: [...zone.aliases], postalCodes: [...zone.postalCodes] }));
}

export function normalizeDeliveryZoneText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function pointInPolygon(point: DeliveryZonePoint, polygon: DeliveryZonePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses = (a.longitude > point.longitude) !== (b.longitude > point.longitude) &&
      point.latitude < ((b.latitude - a.latitude) * (point.longitude - a.longitude)) /
        ((b.longitude - a.longitude) || Number.EPSILON) + a.latitude;
    if (crosses) inside = !inside;
  }
  return inside;
}

function distanceKm(a: DeliveryZonePoint, b: DeliveryZonePoint): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const firstLatitude = toRadians(a.latitude);
  const secondLatitude = toRadians(b.latitude);
  const h = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function containsZoneText(haystack: string, candidate: string): boolean {
  const needle = normalizeDeliveryZoneText(candidate);
  return !!needle && (` ${haystack} `).includes(` ${needle} `);
}

export function findDeliveryZone(
  zones: DeliveryZone[],
  input: { town?: unknown; address?: unknown; location?: unknown; coordinates?: DeliveryZonePoint | null } = {},
): DeliveryZone | null {
  if (zones.length === 0) return null;

  const explicitTown = normalizeDeliveryZoneText(input.town);
  const explicitZone = explicitTown
    ? zones.find((zone) =>
        [zone.town, ...zone.aliases].some((value) => normalizeDeliveryZoneText(value) === explicitTown),
      ) ?? null
    : null;

  const point = input.coordinates ?? null;
  if (point) {
    const spatialZones = zones.filter((zone) => zone.polygon || (zone.center && zone.radiusKm != null));
    const polygonMatch = spatialZones.find((zone) => zone.polygon && pointInPolygon(point, zone.polygon));
    if (polygonMatch) return polygonMatch;
    const radiusMatch = spatialZones.find((zone) =>
      zone.center && zone.radiusKm != null && distanceKm(zone.center, point) <= zone.radiusKm,
    );
    if (radiusMatch) return radiusMatch;

    if (explicitZone) {
      const hasSpatialBoundary = Boolean(explicitZone.polygon || (explicitZone.center && explicitZone.radiusKm != null));
      return hasSpatialBoundary ? null : explicitZone;
    }
  }

  if (explicitZone) return explicitZone;

  const addressText = normalizeDeliveryZoneText(`${String(input.address ?? '')} ${String(input.location ?? '')}`);
  const matchedByText = zones
    .flatMap((zone) => [zone.town, ...zone.aliases].map((label) => ({ zone, label })))
    .filter(({ label }) => containsZoneText(addressText, label))
    .sort((a, b) => normalizeDeliveryZoneText(b.label).length - normalizeDeliveryZoneText(a.label).length)[0];
  if (matchedByText) return matchedByText.zone;

  const digits: string[] = `${String(input.address ?? '')} ${String(input.location ?? '')}`.match(/\b\d{5}\b/g) ?? [];
  const postalMatch = zones.find((zone) => zone.postalCodes.some((code) => digits.includes(code)));
  if (postalMatch) return postalMatch;

  return null;
}
