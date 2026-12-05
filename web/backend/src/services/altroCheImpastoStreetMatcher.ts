import streets from '../data/altrocheimpastoDeliveryStreets.json';

export interface AltroStreetEntry {
  street: string;
  comune: string;
  latitude: number;
  longitude: number;
}

export type AltroStreetMatch =
  | { status: 'unique'; match: AltroStreetEntry; alternatives: AltroStreetEntry[] }
  | { status: 'ambiguous'; alternatives: AltroStreetEntry[] }
  | { status: 'none'; alternatives: [] };

function normalize(value: unknown) {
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

const entries = (streets as any[]).map((row) => ({
  street: String(row.street),
  comune: String(row.comune),
  latitude: Number(row.lat),
  longitude: Number(row.lon),
  names: [row.street, ...String(row.other_names ?? '').split(';').filter(Boolean)].map(normalize),
}));

export function matchAltroCheImpastoStreet(street: string, town: string): AltroStreetMatch {
  const wantedStreet = normalize(street);
  const normalizedTown = normalize(town);
  const wantedTown = LOCALITY_TO_COMUNE[normalizedTown] ?? normalizedTown;
  if (!wantedStreet) return { status: 'none', alternatives: [] };

  const candidates = entries
    .filter((entry) => !wantedTown || normalize(entry.comune) === wantedTown)
    .map((entry) => ({
      entry,
      distance: Math.min(...entry.names.map((name) => editDistance(wantedStreet, name))),
    }))
    .filter(({ distance }) => distance <= Math.max(1, Math.ceil(wantedStreet.length * 0.12)))
    .sort((a, b) => a.distance - b.distance || a.entry.street.localeCompare(b.entry.street, 'it'));

  const deduplicated = [...new Map(candidates.map(({ entry, distance }) => [
    `${normalize(entry.street)}|${normalize(entry.comune)}`,
    { entry, distance },
  ])).values()];
  if (deduplicated.length === 0) return { status: 'none', alternatives: [] };

  const bestDistance = deduplicated[0].distance;
  const close = deduplicated.filter(({ distance }) => distance <= bestDistance + 1).slice(0, 5);
  if (close.length > 1) {
    return { status: 'ambiguous', alternatives: close.map(({ entry }) => entry) };
  }
  return {
    status: 'unique',
    match: deduplicated[0].entry,
    alternatives: deduplicated.slice(1, 5).map(({ entry }) => entry),
  };
}

export function formatAltroStreetAlternative(entry: AltroStreetEntry) {
  return `${entry.street}, ${entry.comune}`;
}
