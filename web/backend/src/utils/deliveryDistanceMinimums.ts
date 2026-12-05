export interface DeliveryDistanceMinimumTier {
  maxKm: number;
  minimumOrder: number;
}

export const ALTRO_CHE_IMPASTO_DISTANCE_MINIMUMS: DeliveryDistanceMinimumTier[] = [
  { maxKm: 3, minimumOrder: 12 },
  { maxKm: 3.5, minimumOrder: 18 },
  { maxKm: 5, minimumOrder: 20 },
  { maxKm: 5.5, minimumOrder: 30 },
  { maxKm: 7, minimumOrder: 50 },
  { maxKm: 10, minimumOrder: 70 },
];

function validTiers(value: unknown): DeliveryDistanceMinimumTier[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((tier: any) => ({ maxKm: Number(tier?.maxKm), minimumOrder: Number(tier?.minimumOrder) }))
    .filter((tier) => Number.isFinite(tier.maxKm) && tier.maxKm >= 0
      && Number.isFinite(tier.minimumOrder) && tier.minimumOrder >= 0)
    .sort((a, b) => a.maxKm - b.maxKm);
}

export function getDeliveryDistanceMinimumOrder(restaurant: any, distanceKm: number): number | null {
  const configured = validTiers(restaurant?.deliveryDistanceMinimumOrders);
  const tiers = configured.length > 0
    ? configured
    : String(restaurant?.slug ?? '').trim().toLowerCase() === 'altrocheimpasto'
      ? ALTRO_CHE_IMPASTO_DISTANCE_MINIMUMS
      : [];
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return null;
  return tiers.find((tier) => distanceKm <= tier.maxKm)?.minimumOrder ?? null;
}
