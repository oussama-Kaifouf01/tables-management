const REVOLUT_API_VERSION = process.env.REVOLUT_API_VERSION || '2024-09-01';

type RevolutEnvironment = 'sandbox' | 'production';

type CreateRevolutOrderInput = {
  apiKey: string;
  environment: RevolutEnvironment;
  amount: number;
  currency: string;
  description: string;
  redirectUrl: string;
  merchantOrderExtRef?: string;
  metadata?: Record<string, unknown>;
};

function baseUrl(environment: RevolutEnvironment) {
  return environment === 'sandbox'
    ? 'https://sandbox-merchant.revolut.com'
    : 'https://merchant.revolut.com';
}

function envValue(names: string[]) {
  for (const name of names) {
    const value = String(process.env[name] ?? '').trim();
    if (value) return value;
  }
  return '';
}

export function getGlobalRevolutSandboxStatus() {
  const apiKey = envValue([
    'REVOLUT_SANDBOX_API_KEY',
    'REVOLUT_SANDBOX_SECRET_KEY',
  ]);
  const publicKey = envValue([
    'REVOLUT_SANDBOX_PUBLIC_KEY',
    'REVOLUT_SANDBOX_MERCHANT_PUBLIC_KEY',
  ]);

  return {
    apiKeyConfigured: apiKey.length > 0,
    publicKeyConfigured: publicKey.length > 0,
    configured: apiKey.length > 0 && publicKey.length > 0,
  };
}

export function getRestaurantRevolutConfig(restaurant: any) {
  const enabled = restaurant?.onlinePaymentsEnabled === true;
  const environment: RevolutEnvironment =
    restaurant?.revolutEnvironment === 'production' ? 'production' : 'sandbox';
  const apiKey = environment === 'production'
    ? String(restaurant?.revolutProductionApiKey ?? '').trim()
    : envValue([
        'REVOLUT_SANDBOX_API_KEY',
        'REVOLUT_SANDBOX_SECRET_KEY',
      ]);
  const publicKey = environment === 'production'
    ? String(restaurant?.revolutProductionPublicKey ?? '').trim()
    : envValue([
        'REVOLUT_SANDBOX_PUBLIC_KEY',
        'REVOLUT_SANDBOX_MERCHANT_PUBLIC_KEY',
      ]);

  return {
    enabled,
    optional: restaurant?.onlinePaymentsOptional !== false,
    provider: 'revolut' as const,
    environment,
    apiKey,
    publicKey,
    apiConfigured: apiKey.length > 0,
    publicConfigured: publicKey.length > 0,
    configured: enabled && apiKey.length > 0 && publicKey.length > 0,
  };
}

export function toMinorUnits(amount: number, currency: string) {
  const zeroDecimalCurrencies = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
  const factor = zeroDecimalCurrencies.has(currency.toUpperCase()) ? 1 : 100;
  return Math.max(0, Math.round(amount * factor));
}

async function revolutFetch(config: { apiKey: string; environment: RevolutEnvironment }, path: string, init: RequestInit = {}) {
  const response = await fetch(`${baseUrl(config.environment)}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
      'Revolut-Api-Version': REVOLUT_API_VERSION,
      ...(init.headers ?? {}),
    },
  });

  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = body?.message ?? body?.error?.message ?? body?.error ?? `Revolut request failed (${response.status})`;
    throw new Error(String(message));
  }
  return body;
}

export function getRevolutOrderId(order: any) {
  return String(order?.id ?? order?.order_id ?? order?.public_id ?? '').trim();
}

export function getRevolutCheckoutUrl(order: any) {
  return String(order?.checkout_url ?? order?.checkoutUrl ?? order?.hosted_checkout_url ?? '').trim();
}

export function getRevolutOrderToken(order: any) {
  return String(order?.token ?? order?.public_id ?? order?.publicId ?? '').trim();
}

export async function createRevolutOrder(input: CreateRevolutOrderInput) {
  return revolutFetch(
    { apiKey: input.apiKey, environment: input.environment },
    '/api/orders',
    {
      method: 'POST',
      body: JSON.stringify({
        amount: toMinorUnits(input.amount, input.currency),
        currency: input.currency.toUpperCase(),
        description: input.description,
        redirect_url: input.redirectUrl,
        merchant_order_ext_ref: input.merchantOrderExtRef,
        capture_mode: 'automatic',
        metadata: input.metadata,
      }),
    },
  );
}

export async function retrieveRevolutOrder(input: {
  apiKey: string;
  environment: RevolutEnvironment;
  orderId: string;
}) {
  return revolutFetch(
    { apiKey: input.apiKey, environment: input.environment },
    `/api/orders/${encodeURIComponent(input.orderId)}`,
  );
}
