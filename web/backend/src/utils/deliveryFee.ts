export type DeliveryFeeRoundingMode = 'none' | 'nearest' | 'ceil_distance';

export function calculateDistanceDeliveryFee(args: {
  distanceKm: number;
  ratePerKm: number;
  minimumFee: number;
  roundingMode: DeliveryFeeRoundingMode;
}) {
  const billableDistance = args.roundingMode === 'ceil_distance'
    ? Math.ceil(args.distanceKm)
    : args.distanceKm;
  const rawFee = Math.max(args.minimumFee, billableDistance * args.ratePerKm);
  if (args.roundingMode === 'nearest') return Math.round(rawFee);
  return Math.round((rawFee + Number.EPSILON) * 100) / 100;
}
