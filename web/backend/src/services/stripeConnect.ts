import { createHmac, timingSafeEqual } from 'crypto';

export type StripeMode = 'test' | 'live';

type StripeAccountState = {
  id?: string;
  countryCode?: string;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  verificationRequired?: boolean;
};

function configuredMode(): StripeMode {
  const configured = String(process.env.STRIPE_MODE ?? '').trim().toLowerCase();
  if (configured === 'live' || configured === 'production') return 'live';
  if (configured === 'test' || configured === 'sandbox') return 'test';
  const genericKey = String(process.env.STRIPE_SECRET_KEY ?? '').trim();
  return genericKey.startsWith('sk_live_') ? 'live' : 'test';
}

export function getStripeMode(environment?: unknown): StripeMode {
  const selected = String(environment ?? '').trim().toLowerCase();
  if (selected === 'live' || selected === 'production') return 'live';
  if (selected === 'test' || selected === 'sandbox') return 'test';
  return configuredMode();
}

export function getStripeEnvironment(mode = getStripeMode()) {
  return mode === 'live' ? 'production' : 'sandbox';
}

function directValue(restaurant: any, mode: StripeMode, suffix: string) {
  if (restaurant?.stripeCredentialMode !== 'direct') return '';
  const prefix = mode === 'live' ? 'stripeLive' : 'stripeTest';
  return String(restaurant?.[`${prefix}${suffix}`] ?? '').trim();
}

function secretKeyForMode(mode: StripeMode, restaurant?: any) {
  const direct = directValue(restaurant, mode, 'SecretKey');
  if (restaurant?.stripeCredentialMode === 'direct') return direct;
  const modeSpecific = mode === 'live' ? process.env.STRIPE_LIVE_SECRET_KEY : process.env.STRIPE_TEST_SECRET_KEY;
  return String(modeSpecific || process.env.STRIPE_SECRET_KEY || '').trim();
}

function webhookSecretForMode(mode: StripeMode, restaurant?: any) {
  const direct = directValue(restaurant, mode, 'WebhookSecret');
  if (restaurant?.stripeCredentialMode === 'direct') return direct;
  const modeSpecific = mode === 'live' ? process.env.STRIPE_LIVE_WEBHOOK_SECRET : process.env.STRIPE_TEST_WEBHOOK_SECRET;
  return String(modeSpecific || process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

function publishableKeyForMode(mode: StripeMode, restaurant?: any) {
  const direct = directValue(restaurant, mode, 'PublishableKey');
  if (restaurant?.stripeCredentialMode === 'direct') return direct;
  const modeSpecific = mode === 'live' ? process.env.STRIPE_LIVE_PUBLISHABLE_KEY : process.env.STRIPE_TEST_PUBLISHABLE_KEY;
  return String(modeSpecific || process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
}

export function getStripePlatformStatus(mode = getStripeMode()) {
  return {
    mode,
    apiConfigured: Boolean(secretKeyForMode(mode)),
    publishableConfigured: Boolean(publishableKeyForMode(mode)),
    webhookConfigured: Boolean(webhookSecretForMode(mode)),
  };
}

export function getStripePublishableKey(mode = getStripeMode(), restaurant?: any) {
  const key = publishableKeyForMode(mode, restaurant);
  if (!key) throw new Error(`Stripe ${mode} publishable key is not configured.`);
  if (mode === 'test' && key.startsWith('pk_live_')) throw new Error('Stripe mode is test, but a live publishable key is configured.');
  if (mode === 'live' && key.startsWith('pk_test_')) throw new Error('Stripe mode is live, but a test publishable key is configured.');
  return key;
}

export function getStripeAccountState(
  restaurant: any,
  mode = getStripeMode(restaurant?.stripeEnvironment),
): StripeAccountState {
  const prefix = mode === 'live' ? 'stripeLive' : 'stripeTest';
  const id = String(restaurant?.[`${prefix}AccountId`] ?? '').trim();
  return {
    id: id || undefined,
    countryCode: String(restaurant?.[`${prefix}AccountCountry`] ?? '').trim().toUpperCase() || undefined,
    chargesEnabled: restaurant?.[`${prefix}ChargesEnabled`] === true,
    payoutsEnabled: restaurant?.[`${prefix}PayoutsEnabled`] === true,
    detailsSubmitted: restaurant?.[`${prefix}DetailsSubmitted`] === true,
    verificationRequired: restaurant?.[`${prefix}VerificationRequired`] === true,
  };
}

export function getRestaurantStripeConfig(restaurant: any, mode = getStripeMode(restaurant?.stripeEnvironment)) {
  const state = getStripeAccountState(restaurant, mode);
  const direct = restaurant?.stripeCredentialMode === 'direct';
  const platform = direct ? {
    apiConfigured: Boolean(secretKeyForMode(mode, restaurant)),
    publishableConfigured: Boolean(publishableKeyForMode(mode, restaurant)),
    webhookConfigured: Boolean(webhookSecretForMode(mode, restaurant)),
  } : getStripePlatformStatus(mode);
  const enabled = restaurant?.onlinePaymentsEnabled === true;
  const usesSharedSandbox = mode === 'test' && !direct;
  const accountConnected = usesSharedSandbox
    ? platform.apiConfigured && platform.publishableConfigured
    : direct
      ? platform.apiConfigured && platform.publishableConfigured
    : Boolean(state.id && state.chargesEnabled);
  return {
    provider: 'stripe' as const,
    mode,
    environment: getStripeEnvironment(mode),
    enabled,
    optional: restaurant?.onlinePaymentsOptional !== false,
    accountId: state.id ?? '',
    accountCountry: state.countryCode ?? '',
    apiConfigured: platform.apiConfigured,
    webhookConfigured: platform.webhookConfigured,
    usesSharedSandbox,
    credentialMode: direct ? 'direct' : 'connect',
    accountConnected,
    accountStatus: (usesSharedSandbox || direct) && accountConnected
      ? 'connected'
      : !state.id
      ? 'not_connected'
      : state.verificationRequired
        ? 'verification_required'
        : state.chargesEnabled
          ? 'connected'
          : 'verification_required',
    configured: enabled && platform.apiConfigured && platform.publishableConfigured && platform.webhookConfigured && accountConnected,
  };
}

function appendFormValue(form: URLSearchParams, key: string, value: unknown) {
  if (value == null) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => appendFormValue(form, `${key}[${index}]`, item));
    return;
  }
  if (typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      appendFormValue(form, key ? `${key}[${childKey}]` : childKey, childValue);
    }
    return;
  }
  form.append(key, String(value));
}

function formEncode(data: Record<string, unknown>) {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) appendFormValue(form, key, value);
  return form;
}

async function stripeRequest<T = any>(
  mode: StripeMode,
  method: 'GET' | 'POST',
  path: string,
  data?: Record<string, unknown>,
  options: { connectedAccountId?: string; idempotencyKey?: string; restaurant?: any } = {},
): Promise<T> {
  const secretKey = secretKeyForMode(mode, options.restaurant);
  if (!secretKey) throw new Error(`Stripe ${mode} API key is not configured.`);
  if (mode === 'test' && secretKey.startsWith('sk_live_')) throw new Error('Stripe mode is test, but a live API key is configured.');
  if (mode === 'live' && secretKey.startsWith('sk_test_')) throw new Error('Stripe mode is live, but a test API key is configured.');
  const form = data ? formEncode(data) : null;
  const response = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${secretKey}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(options.connectedAccountId ? { 'Stripe-Account': options.connectedAccountId } : {}),
      ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
    },
    ...(form ? { body: form.toString() } : {}),
  });
  const responseText = await response.text();
  let body: any = null;
  try {
    body = responseText ? JSON.parse(responseText) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message = body?.error?.message ?? `Stripe request failed (${response.status}).`;
    throw new Error(String(message));
  }
  return body as T;
}

const STRIPE_ACCOUNTS_V2_VERSION = '2026-10-28.preview';

async function stripeV2Request<T = any>(
  mode: StripeMode,
  method: 'GET' | 'POST',
  path: string,
  data?: Record<string, unknown>,
  options: { idempotencyKey?: string } = {},
): Promise<T> {
  const secretKey = secretKeyForMode(mode);
  if (!secretKey) throw new Error(`Stripe ${mode} API key is not configured.`);
  const response = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${secretKey}`,
      'Stripe-Version': STRIPE_ACCOUNTS_V2_VERSION,
      ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const responseText = await response.text();
  let body: any = null;
  try {
    body = responseText ? JSON.parse(responseText) : null;
  } catch {}
  if (!response.ok) {
    throw new Error(String(body?.error?.message ?? `Stripe request failed (${response.status}).`));
  }
  return body as T;
}

export async function createStripeConnectedAccount(input: {
  restaurantDocumentId: string;
  restaurantName: string;
  restaurantEmail?: string | null;
  countryCode: string;
  mode?: StripeMode;
}) {
  const mode = input.mode ?? getStripeMode();
  return stripeV2Request(mode, 'POST', '/v2/core/accounts', {
    display_name: input.restaurantName,
    ...(input.restaurantEmail ? { contact_email: input.restaurantEmail } : {}),
    dashboard: 'express',
    identity: { country: input.countryCode.toLowerCase() },
    defaults: {
      responsibilities: {
        fees_collector: 'stripe',
        losses_collector: 'stripe',
      },
    },
    configuration: {
      merchant: {
        capabilities: {
          card_payments: { requested: true },
        },
      },
    },
    include: ['configuration.merchant', 'defaults', 'identity', 'requirements'],
  }, {
    idempotencyKey: `restaurant_${input.restaurantDocumentId}_${mode}_connect_account_v2`,
  });
}

export async function createStripeAccountLink(input: {
  accountId: string;
  refreshUrl: string;
  returnUrl: string;
  mode?: StripeMode;
}) {
  return stripeV2Request(input.mode ?? getStripeMode(), 'POST', '/v2/core/account_links', {
    account: input.accountId,
    use_case: {
      type: 'account_onboarding',
      account_onboarding: {
        collection_options: { fields: 'eventually_due', future_requirements: 'include' },
        refresh_url: input.refreshUrl,
        return_url: input.returnUrl,
      },
    },
  });
}

export async function retrieveStripeAccount(accountId: string, mode = getStripeMode()) {
  const include = ['configuration.merchant', 'defaults', 'identity', 'requirements']
    .map((value) => `include[]=${encodeURIComponent(value)}`)
    .join('&');
  return stripeV2Request(mode, 'GET', `/v2/core/accounts/${encodeURIComponent(accountId)}?${include}`);
}

export async function verifyStripeDirectCredentials(restaurant: any, mode = getStripeMode(restaurant?.stripeEnvironment)) {
  return stripeRequest(mode, 'GET', '/v1/account', undefined, { restaurant });
}

export function stripeAccountRestaurantFields(account: any, mode: StripeMode) {
  const prefix = mode === 'live' ? 'stripeLive' : 'stripeTest';
  const requirements = account?.requirements ?? {};
  const due = [
    ...(Array.isArray(requirements.currently_due) ? requirements.currently_due : []),
    ...(Array.isArray(requirements.past_due) ? requirements.past_due : []),
    ...(Array.isArray(requirements.entries)
      ? requirements.entries.filter((entry: any) => {
          const status = String(entry?.minimum_deadline?.status ?? entry?.status ?? '').toLowerCase();
          return status === 'currently_due' || status === 'past_due';
        })
      : []),
  ];
  const cardStatus = String(account?.configuration?.merchant?.capabilities?.card_payments?.status ?? '').toLowerCase();
  const chargesEnabled = account?.charges_enabled === true || ['active', 'enabled'].includes(cardStatus);
  const payoutsStatus = String(account?.configuration?.merchant?.capabilities?.stripe_balance?.status ?? '').toLowerCase();
  const payoutsEnabled = account?.payouts_enabled === true || ['active', 'enabled'].includes(payoutsStatus);
  return {
    [`${prefix}AccountCountry`]: String(account?.country ?? account?.identity?.country ?? '').trim().toUpperCase() || null,
    [`${prefix}ChargesEnabled`]: chargesEnabled,
    [`${prefix}PayoutsEnabled`]: payoutsEnabled,
    [`${prefix}DetailsSubmitted`]: account?.details_submitted === true || (chargesEnabled && due.length === 0),
    [`${prefix}VerificationRequired`]: due.length > 0 || !chargesEnabled,
  };
}

export async function createStripeCheckoutSession(input: {
  restaurant?: any;
  accountId?: string | null;
  orderDocumentId: string;
  restaurantDocumentId: string;
  bookosId: string;
  restaurantName: string;
  amount: number;
  currency: string;
  customerEmail?: string | null;
  returnUrl: string;
  mode?: StripeMode;
}) {
  const mode = input.mode ?? getStripeMode();
  const currency = input.currency.toLowerCase();
  const amount = toStripeMinorUnits(input.amount, currency);
  return stripeRequest(mode, 'POST', '/v1/checkout/sessions', {
    mode: 'payment',
    ui_mode: 'embedded',
    payment_method_types: ['card'],
    return_url: input.returnUrl,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
    line_items: [{
      quantity: 1,
      price_data: {
        currency,
        unit_amount: amount,
        product_data: {
          name: `${input.restaurantName} order ${input.bookosId.slice(-8)}`,
        },
      },
    }],
    metadata: {
      restaurantDocumentId: input.restaurantDocumentId,
      orderDocumentId: input.orderDocumentId,
      bookosId: input.bookosId,
    },
    payment_intent_data: {
      description: `${input.restaurantName} order ${input.bookosId.slice(-8)}`,
      metadata: {
        restaurantDocumentId: input.restaurantDocumentId,
        orderDocumentId: input.orderDocumentId,
        bookosId: input.bookosId,
      },
    },
  }, {
    restaurant: input.restaurant,
    connectedAccountId: input.accountId || undefined,
    idempotencyKey: `order_${input.orderDocumentId}_${mode}_checkout`,
  });
}

export async function retrieveStripeCheckoutSession(input: {
  restaurant?: any;
  sessionId: string;
  accountId?: string | null;
  mode: StripeMode;
}) {
  return stripeRequest(input.mode, 'GET', `/v1/checkout/sessions/${encodeURIComponent(input.sessionId)}`, undefined, {
    restaurant: input.restaurant,
    connectedAccountId: input.accountId || undefined,
  });
}

export async function retrieveStripePaymentIntent(input: {
  paymentIntentId: string;
  accountId?: string | null;
  mode: StripeMode;
}) {
  return stripeRequest(input.mode, 'GET', `/v1/payment_intents/${encodeURIComponent(input.paymentIntentId)}`, undefined, {
    connectedAccountId: input.accountId || undefined,
  });
}

export async function refundStripePayment(input: {
  restaurant?: any;
  paymentIntentId: string;
  accountId?: string | null;
  idempotencyKey: string;
  mode: StripeMode;
  amount?: number;
  currency?: string;
}) {
  return stripeRequest(input.mode, 'POST', '/v1/refunds', {
    payment_intent: input.paymentIntentId,
    ...(input.amount != null && input.currency
      ? { amount: toStripeMinorUnits(input.amount, input.currency) }
      : {}),
  }, {
    restaurant: input.restaurant,
    connectedAccountId: input.accountId || undefined,
    idempotencyKey: input.idempotencyKey,
  });
}

export function toStripeMinorUnits(amount: number, currency: string) {
  const zeroDecimalCurrencies = new Set([
    'bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf',
  ]);
  const factor = zeroDecimalCurrencies.has(currency.toLowerCase()) ? 1 : 100;
  return Math.max(0, Math.round(amount * factor));
}

export function fromStripeMinorUnits(amount: number, currency: string) {
  const zeroDecimalCurrencies = new Set([
    'bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf',
  ]);
  const factor = zeroDecimalCurrencies.has(currency.toLowerCase()) ? 1 : 100;
  return Math.max(0, Number(amount ?? 0) / factor);
}

export function verifyStripeWebhookSignature(
  payload: string | Buffer,
  signatureHeader: string | undefined,
  mode: StripeMode,
  now = Date.now(),
  restaurant?: any,
) {
  const secret = webhookSecretForMode(mode, restaurant);
  if (!secret) throw new Error(`Stripe ${mode} webhook secret is not configured.`);
  if (!signatureHeader) throw new Error('Missing Stripe-Signature header.');
  const parts = signatureHeader.split(',').map((part) => part.trim().split('=', 2));
  const timestampValue = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value).filter(Boolean);
  const timestamp = Number(timestampValue);
  if (!Number.isFinite(timestamp) || Math.abs(Math.floor(now / 1000) - timestamp) > 300 || signatures.length === 0) {
    throw new Error('Invalid or expired Stripe webhook signature.');
  }

  const rawPayload = Buffer.isBuffer(payload) ? payload.toString('utf8') : payload;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawPayload}`, 'utf8').digest();
  const valid = signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const supplied = Buffer.from(signature, 'hex');
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
  if (!valid) throw new Error('Invalid Stripe webhook signature.');
  return JSON.parse(rawPayload);
}
