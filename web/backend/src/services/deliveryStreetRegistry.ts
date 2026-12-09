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

export interface DeliveryLocality {
  comune: string;
  communes: string[];
  area: string | null;
  recognized: boolean;
}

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
  torvaianica: 'pomezia',
  'tor san lorenzo': 'ardea',
  'tor san lorenzo lido': 'ardea',
  'valle carnieria': 'ardea',
  fossignano: 'aprilia',
  'nuova florida': 'ardea',
  'marina di ardea': 'ardea',
  'lido di ardea': 'ardea',
  'lido dei pini': 'ardea',
  'nuova california': 'ardea',
  castagnetta: 'ardea',
  banditella: 'ardea',
  'rio verde': 'ardea',
  'colle romito': 'ardea',
};

// Some spoken areas cross comune boundaries. Keep all valid comuni here so
// registry matching and geocoding can search each one without silently
// forcing the caller's address into the wrong town.
const LOCALITY_TO_COMUNI: Record<string, string[]> = {
  'nuova florida': ['ardea', 'pomezia'],
};

const OFFICIAL_COMUNI = new Set(['ardea', 'pomezia', 'aprilia']);

export function normalizeDeliveryComune(value: unknown) {
  const normalized = normalizeDeliveryStreet(value);
  return LOCALITY_TO_COMUNE[normalized] ?? normalized;
}

export function resolveDeliveryLocality(value: unknown): DeliveryLocality {
  const label = String(value ?? '').trim();
  const normalized = normalizeDeliveryStreet(label);
  const mappedComuni = LOCALITY_TO_COMUNI[normalized];
  if (mappedComuni) {
    return { comune: mappedComuni[0], communes: mappedComuni, area: label || null, recognized: true };
  }
  const mappedComune = LOCALITY_TO_COMUNE[normalized];
  if (mappedComune) return { comune: mappedComune, communes: [mappedComune], area: label || null, recognized: true };
  return {
    comune: normalized,
    communes: normalized ? [normalized] : [],
    area: null,
    recognized: OFFICIAL_COMUNI.has(normalized),
  };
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
  const locality = resolveDeliveryLocality(town);
  if (!wantedStreet) return { status: 'none', alternatives: [] };

  // A populated but unknown locality (for example Anzio) must bypass the
  // registry and use normal geocoding. Otherwise a common street name such as
  // Via Roma could silently be redirected to Ardea.
  if (String(town ?? '').trim() && !locality.recognized) {
    return { status: 'none', alternatives: [] };
  }

  // When a comune or one of its areas was supplied, rank only streets in that
  // comune. Registry suggestions must never cross the requested town border.
  const scopedEntries = locality.recognized
    ? entries.filter((entry) => locality.communes.includes(normalizeDeliveryComune(entry.comune)))
    : entries;

  const isExactEntry = (entry: DeliveryStreetEntry) => [entry.street, ...(entry.otherNames ?? [])]
    .some((name) => normalizeDeliveryStreet(name) === wantedStreet);
  const exactOutsideScope = locality.recognized
    && !scopedEntries.some(isExactEntry)
    && entries.some((entry) => !locality.communes.includes(normalizeDeliveryComune(entry.comune)) && isExactEntry(entry));
  if (exactOutsideScope) return { status: 'none', alternatives: [] };

  const candidates = scopedEntries
    .map((entry) => {
      const canonicalDistance = editDistance(wantedStreet, normalizeDeliveryStreet(entry.street));
      const normalizedAliases = (entry.otherNames ?? []).map(normalizeDeliveryStreet);
      const aliasDistances = normalizedAliases.map((name) => editDistance(wantedStreet, name));
      const names = [normalizeDeliveryStreet(entry.street), ...normalizedAliases];
      const distance = Math.min(canonicalDistance, ...aliasDistances);
      return {
        entry,
        canonicalDistance,
        distance,
        safeFuzzy: distance <= 1 || names.some((name) => (
          editDistance(wantedStreet, name) === 2 && Math.abs(wantedStreet.length - name.length) > 0
        )),
      };
    })
    // Articles and street types are normalized above. Accept one edit, or two
    // edits only when characters were omitted/added; equal-length substitutions
    // must not turn Lauri into Lepri or Mare into Cave.
    .filter(({ safeFuzzy }) => safeFuzzy)
    .sort((a, b) => a.distance - b.distance || a.entry.street.localeCompare(b.entry.street, 'it'));

  const deduplicated = [...new Map(candidates.map(({ entry, distance, canonicalDistance }) => [
    `${normalizeDeliveryStreet(entry.street)}|${normalizeDeliveryComune(entry.comune)}`,
    { entry, distance, canonicalDistance },
  ])).values()];
  if (deduplicated.length === 0) return { status: 'none', alternatives: [] };

  // An exact official name must never lose to a merely similar street (Monza
  // vs Ponza, Tirino vs Ticino/Torino). Prefer it over exact aliases too.
  const canonicalExact = deduplicated.filter(({ canonicalDistance }) => canonicalDistance === 0);
  const exact = canonicalExact.length > 0
    ? canonicalExact
    : deduplicated.filter(({ distance }) => distance === 0);
  const bestDistance = deduplicated[0].distance;
  const close = (exact.length > 0
    ? exact
    : deduplicated.filter(({ distance }) => distance <= bestDistance + 1)).slice(0, 5);

  if (close.length > 1) return { status: 'ambiguous', alternatives: close.map(({ entry }) => entry) };
  return {
    status: 'unique',
    match: close[0].entry,
    alternatives: deduplicated.filter(({ entry }) => entry !== close[0].entry).slice(0, 4).map(({ entry }) => entry),
  };
}

export async function matchDeliveryStreetRegistry(
  strapiInstance: any,
  street: string,
  town: string,
): Promise<DeliveryStreetMatch> {
  const rows = await strapiInstance.documents('api::delivery-street.delivery-street').findMany({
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
