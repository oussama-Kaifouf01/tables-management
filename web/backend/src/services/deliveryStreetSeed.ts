import anncsuAltroStreets from '../data/altrocheimpastoDeliveryStreets.json';
import { normalizeDeliveryComune, normalizeDeliveryStreet } from './deliveryStreetRegistry';

const DATASET = 'anncsu-altro-area-v2-2026-12';

export async function seedDeliveryStreetRegistry(strapiInstance: any) {
  const store = strapiInstance.store({ type: 'plugin', name: 'users-permissions' });
  const markerKey = `delivery_street_registry_${DATASET}`;
  if (await store.get({ key: markerKey })) return;

  const existing = await strapiInstance.documents('api::delivery-street.delivery-street').findMany({
    fields: ['lookupKey'],
    pagination: { pageSize: 5000 },
  });
  const existingKeys = new Set((existing ?? []).map((row: any) => String(row.lookupKey)));
  const uniqueRows = new Map<string, any>();
  for (const row of anncsuAltroStreets as any[]) {
    const normalizedStreet = normalizeDeliveryStreet(row.street);
    const normalizedComune = normalizeDeliveryComune(row.comune);
    const lookupKey = `${normalizedComune}:${normalizedStreet}`;
    uniqueRows.set(lookupKey, {
      lookupKey,
      street: String(row.street),
      normalizedStreet,
      comune: String(row.comune),
      normalizedComune,
      latitude: Number(row.lat),
      longitude: Number(row.lon),
      otherNames: String(row.other_names ?? '').split(';').map((value) => value.trim()).filter(Boolean),
      source: String(row.source ?? 'ANNCSU'),
      houseNumbersInZone: Number(row.house_numbers_in_zone) || null,
      dataset: DATASET,
    });
  }

  const pending = [...uniqueRows.values()].filter((row) => !existingKeys.has(row.lookupKey));
  const concurrency = 20;
  for (let index = 0; index < pending.length; index += concurrency) {
    await Promise.all(pending.slice(index, index + concurrency).map((data) => (
      strapiInstance.documents('api::delivery-street.delivery-street').create({ data })
    )));
  }
  await store.set({ key: markerKey, value: true });
  strapiInstance.log.info(`[delivery-street] seeded ${pending.length} shared ANNCSU street records (${uniqueRows.size} available).`);
}
