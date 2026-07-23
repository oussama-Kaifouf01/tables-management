import crypto from 'crypto';

function deliverySecretKey(): string {
  return (
    process.env.SUNMI_DELIVERY_ACK_SECRET ||
    process.env.JWT_SECRET ||
    process.env.API_TOKEN_SALT ||
    process.env.APP_KEYS ||
    'sunmi-delivery-dev-secret'
  );
}

export function createSunmiDeliveryId(): string {
  return crypto.randomUUID();
}

export function createSunmiDeliverySecret(args: {
  deliveryId: string;
  orderDocumentId: string;
  deviceId?: string | null;
}): string {
  return crypto
    .createHmac('sha256', deliverySecretKey())
    .update(`${args.deliveryId}:${args.orderDocumentId}:${args.deviceId ?? ''}`)
    .digest('hex');
}

export function verifySunmiDeliverySecret(args: {
  deliveryId: string;
  orderDocumentId: string;
  deviceId?: string | null;
  deliverySecret: string;
}): boolean {
  const expected = createSunmiDeliverySecret(args);
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(args.deliverySecret, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
