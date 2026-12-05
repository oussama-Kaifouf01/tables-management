export interface DeliveryStreetEntry {
  street: string;
  comune: string;
  latitude: number;
  longitude: number;
  otherNames: string[];
}

export type DeliveryStreetMatch =
  | { status: 'unique'; match: DeliveryStreetEntry; alternatives: DeliveryStreetEntry[] }
  | { status: 'ambiguous'; alternatives: DeliveryStreetEntry[] }
  | { status: 'none'; alternatives: [] };

export function normalizeDeliveryStreet(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\s*(?:via|viale|vicolo)\b/, 'strada')
    .replace(/\b(?:del|dello|della|dei|degli|delle)\b/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const LOCALITY_TO_COMUNE: Record<string, string> = {
  'campo jemini': 'pomezia',
  'tor san lorenzo': 'ardea',
  'tor san lorenzo lido': 'ardea',
  'valle carnieria': 'ardea',
  fossignano: 'aprilia',
};

export function normalizeDeliveryComune(value: unknown) {
  const normalized = normalizeDeliveryStreet(value);
  return LOCALITY_TO_COMUNE[normalized] ?? normalized;
}

function editDistance(a: string, b: string) {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[b.length];
}

export function matchDeliveryStreetEntries(
  entries: DeliveryStreetEntry[],
  street: string,
  town: string,
): DeliveryStreetMatch {
  const wantedStreet = normalizeDeliveryStreet(street);
  const wantedTown = normalizeDeliveryComune(town);
  if (!wantedStreet) return { status: 'none', alternatives: [] };

  const candidates = entries
    .filter((entry) => !wantedTown || normalizeDeliveryComune(entry.comune) === wantedTown)
    .map((entry) => {
      const names = [entry.street, ...(entry.otherNames ?? [])].map(normalizeDeliveryStreet);
      return { entry, distance: Math.min(...names.map((name) => editDistance(wantedStreet, name))) };
    })
    .filter(({ distance }) => distance <= Math.max(1, Math.ceil(wantedStreet.length * 0.12)))
    .sort((a, b) => a.distance - b.distance || a.entry.street.localeCompare(b.entry.street, 'it'));

  const deduplicated = [...new Map(candidates.map(({ entry, distance }) => [
    `${normalizeDeliveryStreet(entry.street)}|${normalizeDeliveryComune(entry.comune)}`,
    { entry, distance },
  ])).values()];
  if (deduplicated.length === 0) return { status: 'none', alternatives: [] };

  const bestDistance = deduplicated[0].distance;
  const close = deduplicated.filter(({ distance }) => distance <= bestDistance + 1).slice(0, 5);
  if (close.length > 1) return { status: 'ambiguous', alternatives: close.map(({ entry }) => entry) };
  return {
    status: 'unique',
    match: deduplicated[0].entry,
    alternatives: deduplicated.slice(1, 5).map(({ entry }) => entry),
  };
}

export async function matchDeliveryStreetRegistry(
  strapiInstance: any,
  street: string,
  town: string,
): Promise<DeliveryStreetMatch> {
  const normalizedComune = normalizeDeliveryComune(town);
  const rows = await strapiInstance.documents('api::delivery-street.delivery-street').findMany({
    ...(normalizedComune ? { filters: { normalizedComune: { $eq: normalizedComune } } } : {}),
    fields: ['street', 'comune', 'latitude', 'longitude', 'otherNames'],
    pagination: { pageSize: 5000 },
  });
  const entries = (rows ?? []).map((row: any) => ({
    street: String(row.street),
    comune: String(row.comune),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    otherNames: Array.isArray(row.otherNames) ? row.otherNames.map(String) : [],
  }));
  return matchDeliveryStreetEntries(entries, street, town);
}

export function formatDeliveryStreetAlternative(entry: DeliveryStreetEntry) {
  return `${entry.street}, ${entry.comune}`;
}
