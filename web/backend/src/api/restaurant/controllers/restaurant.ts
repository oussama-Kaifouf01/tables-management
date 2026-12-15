import { factories } from '@strapi/strapi';
import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import { PLAN_LIMITS, getMonthlyBookingCounts, type Plan } from '../../../utils/planLimits';
import { getEffectiveAsapAvailability } from '../../../utils/asapAvailability';
import { getDeliveryZones } from '../../../utils/deliveryZones';
import { getGlobalRevolutSandboxStatus } from '../../../services/revolutMerchant';
import {
  createStripeAccountLink,
  createStripeConnectedAccount,
  getStripeAccountState,
  getStripeMode,
  getStripePlatformStatus,
  getRestaurantStripeConfig,
  retrieveStripeAccount,
  stripeAccountRestaurantFields,
  verifyStripeDirectCredentials,
} from '../../../services/stripeConnect';

const DEFAULT_RECEIVER_ADMIN_EMAILS = ['paulo@gmail.com'];

function getReceiverAdminEmails(): string[] {
  return Array.from(new Set([
    ...DEFAULT_RECEIVER_ADMIN_EMAILS,
    process.env.RECEIVER_RESTAURANT_SWITCHER_EMAILS || '',
    process.env.PLATFORM_ADMIN_EMAILS || '',
    process.env.PLATFORM_ADMIN_EMAIL || '',
  ]
    .join(',')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)));
}

function isReceiverAdmin(ctx: any): boolean {
  const email = typeof ctx.state.user?.email === 'string'
    ? ctx.state.user.email.trim().toLowerCase()
    : '';
  return !!email && getReceiverAdminEmails().includes(email);
}

function stripeDashboardUrl() {
  return String(process.env.FRONTEND_URL || 'https://app.sheanswers.com').trim().replace(/\/+$/, '');
}

async function getOwnedStripeRestaurant(strapiInstance: any, userId: number) {
  const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
    filters: { user: { id: { $eq: userId } } },
    fields: [
      'documentId', 'name', 'email',
      'stripeTestAccountId', 'stripeTestAccountCountry', 'stripeTestChargesEnabled', 'stripeTestPayoutsEnabled', 'stripeTestDetailsSubmitted', 'stripeTestVerificationRequired',
      'stripeLiveAccountId', 'stripeLiveAccountCountry', 'stripeLiveChargesEnabled', 'stripeLivePayoutsEnabled', 'stripeLiveDetailsSubmitted', 'stripeLiveVerificationRequired',
    ],
    populate: { address: true },
    pagination: { pageSize: 1 },
  });
  return restaurants?.[0] ?? null;
}

function isValidBusinessDate(value: unknown): value is string {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

async function getReceiverScopedRestaurant(ctx: any, strapiInstance: any) {
  const documentId = ctx.params?.documentId;
  if (!documentId) return null;
  const filters = isReceiverAdmin(ctx)
    ? { documentId: { $eq: documentId } }
    : { documentId: { $eq: documentId }, user: { id: { $eq: ctx.state.user.id } } };
  const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
    filters,
    fields: ['documentId', 'receiverDaySessions'],
    pagination: { pageSize: 1 },
  });
  return restaurants?.[0] ?? null;
}

function receiverDaySessionList(restaurant: any): any[] {
  return Array.isArray(restaurant?.receiverDaySessions) ? restaurant.receiverDaySessions : [];
}

function pickAsapSettings(data: Record<string, any> | undefined | null) {
  const mode = data?.asapAvailabilityMode;
  const acceptAsapOrders = data?.acceptAsapOrders;
  if (typeof acceptAsapOrders !== 'boolean') {
    return { error: 'acceptAsapOrders must be a boolean.' };
  }
  if (mode !== 'schedule' && mode !== 'manual_on' && mode !== 'manual_off') {
    return { error: 'asapAvailabilityMode must be schedule, manual_on, or manual_off.' };
  }

  const asapManualUntil = typeof data?.asapManualUntil === 'string' && data.asapManualUntil.trim()
    ? data.asapManualUntil.trim()
    : null;

  if (asapManualUntil && Number.isNaN(new Date(asapManualUntil).getTime())) {
    return { error: 'asapManualUntil must be an ISO date string.' };
  }

  return {
    data: {
      acceptAsapOrders,
      asapAvailabilityMode: mode,
      asapManualUntil: mode === 'manual_on' ? asapManualUntil : null,
    },
  };
}

function pickReceiptSettings(data: Record<string, any> | undefined | null): { error?: string; data?: Record<string, any> } {
  if (Array.isArray(data?.receiptLayouts)) return pickReceiptLayouts(data);
  if (typeof data?.activeReceiptLayoutId === 'string') {
    const activeReceiptLayoutId = data.activeReceiptLayoutId.trim();
    if (!/^[a-z0-9_-]{1,64}$/i.test(activeReceiptLayoutId)) return { error: 'Invalid activeReceiptLayoutId.' };
    return { data: { activeReceiptLayoutId } };
  }
  const receiptTemplate = data?.receiptTemplate;
  if (receiptTemplate !== 'classic' && receiptTemplate !== 'category_grouped' && receiptTemplate !== 'category_grouped_prices' && receiptTemplate !== 'large_text' && receiptTemplate !== 'large_text_compact_prices' && receiptTemplate !== 'per_uncountable_qty' && receiptTemplate !== 'fish_market') {
    return { error: 'receiptTemplate must be classic, category_grouped, category_grouped_prices, large_text, large_text_compact_prices, per_uncountable_qty, or fish_market.' };
  }
  return { data: { receiptTemplate } };
}

const RECEIPT_LAYOUT_TEMPLATES = new Set(['classic', 'category_grouped', 'category_grouped_prices', 'large_text', 'large_text_compact_prices', 'per_uncountable_qty', 'fish_market']);
const RECEIPT_PAPER_WIDTH_MM = 58;
const RECEIPT_PRINT_WIDTH_PX = 384;
const WIDE_RECEIPT_PAPER_WIDTH_MM = 80;
const WIDE_RECEIPT_PRINT_WIDTH_PX = 576;
const DEFAULT_BITMAP_CONFIG = { preset: 'lamalfitana_style', contentWidthPx: RECEIPT_PRINT_WIDTH_PX, fontSizePx: 22, lineHeightPx: 27, paddingPx: 10, ruleThicknessPx: 2, showLogo: true };
const DEFAULT_RECEIPT_LAYOUTS = [
  { id: 'classic', name: 'Classic', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'classic', config: DEFAULT_BITMAP_CONFIG },
  { id: 'category_grouped', name: 'Category grouped', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'category_grouped', config: DEFAULT_BITMAP_CONFIG },
  { id: 'category_grouped_prices', name: 'Category grouped + prices', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'category_grouped_prices', config: DEFAULT_BITMAP_CONFIG },
  { id: 'large_text', name: 'Large text', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'large_text', config: { ...DEFAULT_BITMAP_CONFIG, fontSizePx: 27, lineHeightPx: 33 } },
  { id: 'large_text_compact_prices', name: 'Large text compact + prices', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'large_text_compact_prices', config: { ...DEFAULT_BITMAP_CONFIG, fontSizePx: 23, lineHeightPx: 28 } },
  { id: 'ultra_compact', name: 'Ultra compact', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'large_text_compact_prices', config: { ...DEFAULT_BITMAP_CONFIG, fontSizePx: 18, lineHeightPx: 21, paddingPx: 4, ruleThicknessPx: 1, showLogo: true } },
  { id: 'per_uncountable_qty', name: 'Per uncountable quantity', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'per_uncountable_qty', config: DEFAULT_BITMAP_CONFIG },
  { id: 'fish_market', name: 'Fish market', paperWidthMm: RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'fish_market', config: DEFAULT_BITMAP_CONFIG },
  { id: 'wide_80mm_category_prices', name: 'Category grouped + prices (80mm)', paperWidthMm: WIDE_RECEIPT_PAPER_WIDTH_MM, renderer: 'native-v1', template: 'category_grouped_prices', config: { ...DEFAULT_BITMAP_CONFIG, contentWidthPx: WIDE_RECEIPT_PRINT_WIDTH_PX, fontSizePx: 24, lineHeightPx: 30, paddingPx: 18, ruleThicknessPx: 2, showLogo: true } },
];

function receiptLayoutState(restaurant: any) {
  const storedLayouts = Array.isArray(restaurant?.receiptLayouts) ? restaurant.receiptLayouts : [];
  const storedIds = new Set(storedLayouts.map((layout: any) => layout?.id));
  const missingDefaults = DEFAULT_RECEIPT_LAYOUTS.filter((layout) => !storedIds.has(layout.id));
  const sourceLayouts = storedLayouts.length ? [...storedLayouts, ...missingDefaults] : DEFAULT_RECEIPT_LAYOUTS;
  const receiptLayouts = sourceLayouts.map((layout: any) => {
    const storedConfig = layout.config ?? {};
    const preset = storedConfig.preset === 'lamalfitana_exact' ? 'lamalfitana_exact' : 'lamalfitana_style';
    const storedWidth = Number(storedConfig.contentWidthPx);
    // 264/272 dots were the legacy 40 mm defaults. Expand only those known
    // defaults; preserve any deliberate custom width and L'Amalfitana's exact
    // 384-dot preset.
    const migrateLegacyWidth = preset !== 'lamalfitana_exact' && (storedWidth === 264 || storedWidth === 272);
    return {
      ...layout,
      paperWidthMm: layout.paperWidthMm === WIDE_RECEIPT_PAPER_WIDTH_MM ? WIDE_RECEIPT_PAPER_WIDTH_MM : RECEIPT_PAPER_WIDTH_MM,
      renderer: 'native-v1',
      config: {
        ...DEFAULT_BITMAP_CONFIG,
        ...storedConfig,
        preset,
        contentWidthPx: layout.paperWidthMm === WIDE_RECEIPT_PAPER_WIDTH_MM
          ? WIDE_RECEIPT_PRINT_WIDTH_PX
          : (migrateLegacyWidth ? RECEIPT_PRINT_WIDTH_PX : (storedConfig.contentWidthPx ?? RECEIPT_PRINT_WIDTH_PX)),
      },
    };
  });
  const preferredId = typeof restaurant?.activeReceiptLayoutId === 'string'
    ? restaurant.activeReceiptLayoutId
    : restaurant?.receiptTemplate;
  const activeReceiptLayoutId = receiptLayouts.some((layout: any) => layout.id === preferredId)
    ? preferredId
    : receiptLayouts[0].id;
  return { receiptLayouts, activeReceiptLayoutId };
}

function canonicalJson(value: any): string {
  const normalize = (entry: any): any => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (entry && typeof entry === 'object') {
      return Object.keys(entry).sort().reduce((result, key) => {
        result[key] = normalize(entry[key]);
        return result;
      }, {} as Record<string, any>);
    }
    return entry;
  };
  return JSON.stringify(normalize(value));
}

async function ensureReceiptLayouts(strapiInstance: any, restaurant: any) {
  const state = receiptLayoutState(restaurant);
  if (!Array.isArray(restaurant?.receiptLayouts) || canonicalJson(restaurant.receiptLayouts) !== canonicalJson(state.receiptLayouts) || restaurant.activeReceiptLayoutId !== state.activeReceiptLayoutId) {
    await strapiInstance.documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: state,
    });
  }
  return state;
}

function pickReceiptLayouts(data: Record<string, any> | undefined | null) {
  const input = data?.receiptLayouts;
  if (!Array.isArray(input) || input.length < 1 || input.length > 20) return { error: 'receiptLayouts must contain 1 to 20 layouts.' };
  const ids = new Set<string>();
  const receiptLayouts = [];
  for (const raw of input) {
    const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
    const template = raw?.template;
    if (!/^[a-z0-9_-]{1,64}$/i.test(id) || ids.has(id)) return { error: 'Every layout needs a unique valid id.' };
    if (!name || name.length > 80) return { error: 'Every layout needs a name of at most 80 characters.' };
    if (!RECEIPT_LAYOUT_TEMPLATES.has(template)) return { error: 'Invalid receipt layout template.' };
    ids.add(id);
    const config = raw?.config ?? {};
    const numberInRange = (value: any, fallback: number, min: number, max: number) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
    };
    const paperWidthMm = Number(raw?.paperWidthMm) === WIDE_RECEIPT_PAPER_WIDTH_MM ? WIDE_RECEIPT_PAPER_WIDTH_MM : RECEIPT_PAPER_WIDTH_MM;
    const printWidthPx = paperWidthMm === WIDE_RECEIPT_PAPER_WIDTH_MM ? WIDE_RECEIPT_PRINT_WIDTH_PX : RECEIPT_PRINT_WIDTH_PX;
    receiptLayouts.push({
      id, name, paperWidthMm, renderer: 'native-v1', template,
      config: {
        preset: config.preset === 'lamalfitana_exact'
          ? 'lamalfitana_exact'
          : config.preset === 'default'
            ? 'default'
            : 'lamalfitana_style',
        contentWidthPx: numberInRange(config.contentWidthPx, printWidthPx, 200, printWidthPx),
        fontSizePx: numberInRange(config.fontSizePx, 22, 14, 34),
        lineHeightPx: numberInRange(config.lineHeightPx, 27, 16, 42),
        paddingPx: numberInRange(config.paddingPx, 10, 0, 24),
        ruleThicknessPx: numberInRange(config.ruleThicknessPx, 2, 1, 5),
        showLogo: config.showLogo !== false,
      },
    });
  }
  const requestedActive = typeof data?.activeReceiptLayoutId === 'string' ? data.activeReceiptLayoutId.trim() : '';
  const activeReceiptLayoutId = ids.has(requestedActive) ? requestedActive : receiptLayouts[0].id;
  return { data: { receiptLayouts, activeReceiptLayoutId } };
}

export default factories.createCoreController('api::restaurant.restaurant', ({ strapi }) => ({
  async create(ctx) {
    await this.validateQuery(ctx);
    const sanitizedQuery = await this.sanitizeQuery(ctx);

    // Sanitize the request body fields (excludes restricted fields like 'user')
    const { data } = ctx.request.body as { data?: Record<string, unknown> };
    const sanitizedInput = await this.sanitizeInput(data ?? {}, ctx) as Record<string, unknown>;

    // Enforce one restaurant per user
    const existing = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['id'],
      pagination: { pageSize: 1 },
    });
    if (existing.length > 0) {
      return ctx.badRequest('You already have a restaurant. Only one restaurant per account is allowed.');
    }

    // Inject the authenticated user server-side after sanitization
    const document = await (strapi as any).documents('api::restaurant.restaurant').create({
      ...sanitizedQuery,
      data: {
        ...sanitizedInput,
        user: ctx.state.user.id,
      },
    });

    const sanitizedOutput = await this.sanitizeOutput(document, ctx);
    return this.transformResponse(sanitizedOutput);
  },

  async findMe(ctx) {
    // A paired POS must initialize from exactly the restaurant encoded in its
    // device token. Portal sessions may continue to list all owned restaurants.
    const deviceRestaurantId = ctx.state.posDevice?.restaurantId;
    const entities = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters: deviceRestaurantId
        ? { documentId: { $eq: deviceRestaurantId }, user: { id: { $eq: ctx.state.user.id } } }
        : { user: { id: { $eq: ctx.state.user.id } } },
      populate: { address: true, bookingPageConfig: { populate: { logo: true } }, ticketLogo: true },
    });
    if (!entities.length) {
      const sanitizedEntities = await this.sanitizeOutput(entities, ctx);
      return this.transformResponse(sanitizedEntities);
    }

    const receiptStateByRestaurant = new Map<string, any>();
    await Promise.all(entities.map(async (restaurant: any) => {
      receiptStateByRestaurant.set(restaurant.documentId, await ensureReceiptLayouts(strapi as any, restaurant));
    }));
    const openingHours = await (strapi as any).documents('api::opening-hour.opening-hour').findMany({
      filters: { restaurant: { documentId: { $in: entities.map((restaurant: any) => restaurant.documentId) } } },
      populate: { restaurant: { fields: ['documentId'] } },
      pagination: { pageSize: 1000 },
    });
    const openingHoursByRestaurant = new Map<string, any[]>();
    for (const openingHour of openingHours ?? []) {
      const restaurantDocumentId = openingHour.restaurant?.documentId;
      if (!restaurantDocumentId) continue;
      openingHoursByRestaurant.set(restaurantDocumentId, [
        ...(openingHoursByRestaurant.get(restaurantDocumentId) ?? []),
        openingHour,
      ]);
    }
    const sandboxRevolut = getGlobalRevolutSandboxStatus();
    const effectiveAsapByRestaurant = new Map<string, ReturnType<typeof getEffectiveAsapAvailability>>();
    const withEffectiveAsap = entities.map((restaurant: any) => {
      const asap = getEffectiveAsapAvailability(
        restaurant,
        openingHoursByRestaurant.get(restaurant.documentId) ?? [],
      );
      const stripeMode = getStripeMode(restaurant.stripeEnvironment);
      const stripe = getStripeAccountState(restaurant, stripeMode);
      const stripeConfig = getRestaurantStripeConfig(restaurant, stripeMode);
      effectiveAsapByRestaurant.set(restaurant.documentId, asap);
      return {
        ...restaurant,
        acceptAsapOrders: asap.acceptAsapOrders,
        asapAvailabilityMode: asap.asapAvailabilityMode,
        asapManualUntil: asap.asapManualUntil,
        asapScheduleOpen: asap.asapScheduleOpen,
        asapManualExpiredToday: asap.asapManualExpiredToday,
        revolutSandboxConfigured: sandboxRevolut.apiKeyConfigured,
        revolutProductionConfigured: Boolean(String(restaurant.revolutProductionApiKey ?? '').trim()),
        revolutSandboxPublicConfigured: sandboxRevolut.publicKeyConfigured,
        revolutProductionPublicConfigured: Boolean(String(restaurant.revolutProductionPublicKey ?? '').trim()),
        stripeStatus: {
          mode: stripeMode,
          platformConfigured: stripeConfig.apiConfigured,
          webhookConfigured: stripeConfig.webhookConfigured,
          accountStatus: stripeConfig.accountStatus,
          connected: stripeConfig.accountConnected,
          chargesEnabled: stripeConfig.accountConnected,
          payoutsEnabled: stripe.payoutsEnabled === true,
          detailsSubmitted: stripe.detailsSubmitted === true,
          countryCode: stripe.countryCode ?? null,
        },
      };
    });

    const sanitizedEntities = await this.sanitizeOutput(withEffectiveAsap, ctx);
    const response = this.transformResponse(sanitizedEntities) as any;
    response.data = (response.data ?? []).map((restaurant: any) => {
      const asap = effectiveAsapByRestaurant.get(restaurant.documentId);
      const source = entities.find((entity: any) => entity.documentId === restaurant.documentId);
      return {
        ...restaurant,
        receiptTemplate: source?.receiptTemplate ?? 'classic',
        ...receiptStateByRestaurant.get(restaurant.documentId),
        deliveryZones: getDeliveryZones(source ?? restaurant),
        stripeStatus: (withEffectiveAsap as any[]).find((entity) => entity.documentId === restaurant.documentId)?.stripeStatus ?? null,
        ...(asap
          ? {
              asapScheduleOpen: asap.asapScheduleOpen,
              asapManualExpiredToday: asap.asapManualExpiredToday,
              revolutSandboxConfigured: (withEffectiveAsap as any[]).some(
                (entity) => entity.documentId === restaurant.documentId && entity.revolutSandboxConfigured,
              ),
              revolutProductionConfigured: (withEffectiveAsap as any[]).some(
                (entity) => entity.documentId === restaurant.documentId && entity.revolutProductionConfigured,
              ),
              revolutSandboxPublicConfigured: (withEffectiveAsap as any[]).some(
                (entity) => entity.documentId === restaurant.documentId && entity.revolutSandboxPublicConfigured,
              ),
              revolutProductionPublicConfigured: (withEffectiveAsap as any[]).some(
                (entity) => entity.documentId === restaurant.documentId && entity.revolutProductionPublicConfigured,
              ),
            }
          : {}),
      };
    });
    return response;
  },

  async connectStripe(ctx) {
    const strapiInstance = strapi as any;
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized('Authentication required.');
    const restaurant = await getOwnedStripeRestaurant(strapiInstance, userId);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const requestedEnvironment = String(ctx.request.body?.environment ?? restaurant.stripeEnvironment ?? 'sandbox').trim().toLowerCase();
    if (!['sandbox', 'production'].includes(requestedEnvironment)) {
      return ctx.badRequest('Stripe environment must be sandbox or production.');
    }
    const mode = getStripeMode(requestedEnvironment);
    const platform = getStripePlatformStatus(mode);
    if (!platform.apiConfigured) {
      ctx.status = 503;
      ctx.body = { error: `Stripe ${mode} payments are not configured.` };
      return;
    }
    const countryCode = String(restaurant.address?.countryCode ?? '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      return ctx.badRequest('Add the restaurant business country using its two-letter ISO country code in settings before connecting Stripe.');
    }

    const prefix = mode === 'live' ? 'stripeLive' : 'stripeTest';
    let accountId = String(restaurant[`${prefix}AccountId`] ?? '').trim();
    const savedCountry = String(restaurant[`${prefix}AccountCountry`] ?? '').trim().toUpperCase();
    if (accountId && savedCountry && savedCountry !== countryCode) {
      return ctx.badRequest('A connected Stripe account cannot change its registered country. Contact support to connect the restaurant under a different country.');
    }
    try {
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: {
          onlinePaymentProvider: 'stripe',
          stripeCredentialMode: 'connect',
          stripeEnvironment: requestedEnvironment,
          onlinePaymentsEnabled: false,
        },
      });
      restaurant.stripeEnvironment = requestedEnvironment;
      if (!accountId) {
        const account = await createStripeConnectedAccount({
          restaurantDocumentId: restaurant.documentId,
          restaurantName: restaurant.name ?? 'Restaurant',
          restaurantEmail: restaurant.email,
          countryCode,
          mode,
        });
        accountId = String(account?.id ?? '').trim();
        if (!accountId) throw new Error('Stripe did not return a connected account ID.');
        const accountFields = stripeAccountRestaurantFields(account, mode);
        await strapiInstance.documents('api::restaurant.restaurant').update({
          documentId: restaurant.documentId,
          data: {
            [`${prefix}AccountId`]: accountId,
            ...accountFields,
            [`${prefix}AccountCountry`]: accountFields[`${prefix}AccountCountry`] || countryCode,
          },
        });
      }

      const settingsUrl = `${stripeDashboardUrl()}/settings`;
      const link = await createStripeAccountLink({
        accountId,
        mode,
        refreshUrl: `${settingsUrl}?stripe=refresh`,
        returnUrl: `${settingsUrl}?stripe=return`,
      });
      const url = String(link?.url ?? '').trim();
      if (!url) throw new Error('Stripe did not return an onboarding link.');
      ctx.body = { data: { url, mode } };
    } catch (error: any) {
      strapiInstance.log.warn(`[stripe-connect] onboarding link failed for ${restaurant.documentId}: ${error?.message ?? error}`);
      return ctx.badGateway(error?.message ?? 'Could not start Stripe onboarding.');
    }
  },

  async refreshStripeStatus(ctx) {
    const strapiInstance = strapi as any;
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized('Authentication required.');
    const restaurant = await getOwnedStripeRestaurant(strapiInstance, userId);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    const mode = getStripeMode(restaurant.stripeEnvironment);
    const platform = getStripePlatformStatus(mode);
    if (!platform.apiConfigured) {
      ctx.status = 503;
      ctx.body = { error: `Stripe ${mode} payments are not configured.` };
      return;
    }

    const state = getStripeAccountState(restaurant, mode);
    if (!state.id) return ctx.badRequest('Connect the restaurant to Stripe first.');
    try {
      const account = await retrieveStripeAccount(state.id, mode);
      const fields = stripeAccountRestaurantFields(account, mode);
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: {
          ...fields,
          ...(fields[`${mode === 'live' ? 'stripeLive' : 'stripeTest'}ChargesEnabled`] === true
            ? { onlinePaymentsEnabled: true }
            : {}),
        },
      });
      const updated = { ...restaurant, ...fields };
      const next = getStripeAccountState(updated, mode);
      ctx.body = {
        data: {
          mode,
          accountStatus: !next.id
            ? 'not_connected'
            : next.verificationRequired
              ? 'verification_required'
              : next.chargesEnabled
                ? 'connected'
                : 'verification_required',
          connected: Boolean(next.id && next.chargesEnabled),
          chargesEnabled: next.chargesEnabled === true,
          payoutsEnabled: next.payoutsEnabled === true,
          detailsSubmitted: next.detailsSubmitted === true,
          countryCode: next.countryCode ?? null,
        },
      };
    } catch (error: any) {
      strapiInstance.log.warn(`[stripe-connect] status refresh failed for ${restaurant.documentId}: ${error?.message ?? error}`);
      return ctx.badGateway(error?.message ?? 'Could not refresh Stripe account status.');
    }
  },

  async setStripeCredentials(ctx) {
    const strapiInstance = strapi as any;
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized('Authentication required.');
    const documentId = String(ctx.params?.documentId ?? '').trim();
    if (!documentId) return ctx.badRequest('Restaurant document id is required.');
    const filters = isReceiverAdmin(ctx)
      ? { documentId: { $eq: documentId } }
      : { documentId: { $eq: documentId }, user: { id: { $eq: userId } } };
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters,
      fields: ['documentId', 'stripeCredentialMode', 'stripeEnvironment'],
      pagination: { pageSize: 1 },
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found or access denied.');

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const environment = String(body.environment ?? '').trim().toLowerCase();
    if (!['sandbox', 'production'].includes(environment)) return ctx.badRequest('environment must be sandbox or production.');
    const mode: 'test' | 'live' = environment === 'production' ? 'live' : 'test';
    const publishableKey = String(body.publishableKey ?? '').trim();
    const secretKey = String(body.secretKey ?? '').trim();
    const webhookSecret = String(body.webhookSecret ?? '').trim();
    const expectedPk = mode === 'live' ? 'pk_live_' : 'pk_test_';
    const expectedSk = mode === 'live' ? 'sk_live_' : 'sk_test_';
    if (!publishableKey.startsWith(expectedPk)) return ctx.badRequest(`publishableKey must begin with ${expectedPk}`);
    if (!secretKey.startsWith(expectedSk)) return ctx.badRequest(`secretKey must begin with ${expectedSk}`);
    if (!webhookSecret.startsWith('whsec_')) return ctx.badRequest('webhookSecret must begin with whsec_.');

    const prefix = mode === 'live' ? 'stripeLive' : 'stripeTest';
    const candidate = {
      ...restaurant,
      stripeCredentialMode: 'direct',
      stripeEnvironment: environment,
      [`${prefix}PublishableKey`]: publishableKey,
      [`${prefix}SecretKey`]: secretKey,
      [`${prefix}WebhookSecret`]: webhookSecret,
    };
    try {
      const account = await verifyStripeDirectCredentials(candidate, mode);
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId,
        data: {
          stripeCredentialMode: 'direct',
          stripeEnvironment: environment,
          onlinePaymentProvider: 'stripe',
          onlinePaymentsEnabled: body.enabled !== false,
          [`${prefix}PublishableKey`]: publishableKey,
          [`${prefix}SecretKey`]: secretKey,
          [`${prefix}WebhookSecret`]: webhookSecret,
        },
      });
      ctx.body = { data: {
        restaurantDocumentId: documentId,
        credentialMode: 'direct',
        environment,
        enabled: body.enabled !== false,
        accountId: String(account?.id ?? '') || null,
        publishableKeyConfigured: true,
        secretKeyConfigured: true,
        webhookSecretConfigured: true,
      } };
    } catch (error: any) {
      strapiInstance.log.warn(`[stripe-direct] credential validation failed for ${documentId}: ${error?.message ?? error}`);
      return ctx.badRequest('Stripe rejected these credentials. Nothing was saved.');
    }
  },

  async receiverSwitchRestaurants(ctx) {
    if (!isReceiverAdmin(ctx)) return ctx.forbidden('Receiver admin only.');

    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      fields: ['id', 'documentId', 'name', 'slug', 'currency', 'timezoneId', 'onboardingCompleted', 'receiptTemplate'],
      populate: { ticketLogo: true },
      sort: ['name:asc'],
      pagination: { pageSize: 500 },
    });

    const sanitized = await this.sanitizeOutput(restaurants, ctx);
    const response = this.transformResponse(sanitized) as any;
    response.data = (response.data ?? []).map((restaurant: any) => {
      const source = restaurants.find((entity: any) => entity.documentId === restaurant.documentId);
      return { ...restaurant, receiptTemplate: source?.receiptTemplate ?? 'classic' };
    });
    return response;
  },

  async receiverActiveRestaurant(ctx) {
    const documentId = ctx.params?.documentId;
    if (!documentId) return ctx.badRequest('documentId required.');

    const filters = isReceiverAdmin(ctx)
      ? { documentId: { $eq: documentId } }
      : { documentId: { $eq: documentId }, user: { id: { $eq: ctx.state.user.id } } };

    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters,
      populate: { address: true, bookingPageConfig: { populate: { logo: true } }, ticketLogo: true },
      pagination: { pageSize: 1 },
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    const receiptState = await ensureReceiptLayouts(strapi as any, restaurant);

    const openingHours = await (strapi as any).documents('api::opening-hour.opening-hour').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      pagination: { pageSize: 1000 },
    });
    const asap = getEffectiveAsapAvailability(restaurant, openingHours ?? []);
    const payload = {
      ...restaurant,
      acceptAsapOrders: asap.acceptAsapOrders,
      asapAvailabilityMode: asap.asapAvailabilityMode,
      asapManualUntil: asap.asapManualUntil,
      asapScheduleOpen: asap.asapScheduleOpen,
      asapManualExpiredToday: asap.asapManualExpiredToday,
    };

    const sanitized = await this.sanitizeOutput(payload, ctx);
    const response = this.transformResponse(sanitized) as any;
    response.data = {
      ...response.data,
      receiptTemplate: restaurant.receiptTemplate ?? 'classic',
      ...receiptState,
      asapScheduleOpen: asap.asapScheduleOpen,
      asapManualExpiredToday: asap.asapManualExpiredToday,
    };
    return response;
  },

  async updateReceiverAsapSettings(ctx) {
    const documentId = ctx.params?.documentId;
    if (!documentId) return ctx.badRequest('documentId required.');

    const picked = pickAsapSettings(ctx.request.body?.data);
    if (picked.error) return ctx.badRequest(picked.error);

    const filters = isReceiverAdmin(ctx)
      ? { documentId: { $eq: documentId } }
      : { documentId: { $eq: documentId }, user: { id: { $eq: ctx.state.user.id } } };

    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters,
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
    if (!restaurants?.[0]) return ctx.notFound('Restaurant not found.');

    await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId,
      data: picked.data,
    });

    const updated = await (strapi as any).documents('api::restaurant.restaurant').findOne({
      documentId,
      populate: { address: true, bookingPageConfig: true, ticketLogo: true },
    });
    const openingHours = await (strapi as any).documents('api::opening-hour.opening-hour').findMany({
      filters: { restaurant: { documentId: { $eq: documentId } } },
      pagination: { pageSize: 1000 },
    });
    const asap = getEffectiveAsapAvailability(updated, openingHours ?? []);
    const payload = {
      ...updated,
      acceptAsapOrders: asap.acceptAsapOrders,
      asapAvailabilityMode: asap.asapAvailabilityMode,
      asapManualUntil: asap.asapManualUntil,
      asapScheduleOpen: asap.asapScheduleOpen,
      asapManualExpiredToday: asap.asapManualExpiredToday,
    };

    const sanitized = await this.sanitizeOutput(payload, ctx);
    const response = this.transformResponse(sanitized) as any;
    response.data = {
      ...response.data,
      asapScheduleOpen: asap.asapScheduleOpen,
      asapManualExpiredToday: asap.asapManualExpiredToday,
    };
    return response;
  },

  async updateReceiverReceiptSettings(ctx) {
    const documentId = ctx.params?.documentId;
    if (!documentId) return ctx.badRequest('documentId required.');

    const picked = pickReceiptSettings(ctx.request.body?.data);
    if (picked.error) return ctx.badRequest(picked.error);

    const filters = isReceiverAdmin(ctx)
      ? { documentId: { $eq: documentId } }
      : { documentId: { $eq: documentId }, user: { id: { $eq: ctx.state.user.id } } };

    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters,
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
    if (!restaurants?.[0]) return ctx.notFound('Restaurant not found.');

    let updateData: any = picked.data;
    if (picked.data?.activeReceiptLayoutId && !picked.data.receiptLayouts) {
      const current = await (strapi as any).documents('api::restaurant.restaurant').findOne({ documentId });
      const receiptState = await ensureReceiptLayouts(strapi as any, current);
      const selected = receiptState.receiptLayouts.find((layout: any) => layout?.id === picked.data.activeReceiptLayoutId);
      if (!selected) return ctx.badRequest('The selected receipt layout does not exist.');
      updateData = { ...picked.data, receiptTemplate: selected.template };
    }
    const updated = await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId,
      data: updateData,
    });
    const sanitized = await this.sanitizeOutput(updated, ctx);
    const response = this.transformResponse(sanitized) as any;
    response.data = {
      ...response.data,
      receiptTemplate: updated.receiptTemplate ?? updateData.receiptTemplate ?? 'classic',
      receiptLayouts: updated.receiptLayouts ?? [],
      activeReceiptLayoutId: updated.activeReceiptLayoutId ?? null,
    };
    return response;
  },

  // ── Debug helpers (auth-scoped, only deletes own restaurant's data) ─────────

  async receiverDaySessions(ctx) {
    const restaurant = await getReceiverScopedRestaurant(ctx, strapi);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    return ctx.send({ data: { sessions: receiverDaySessionList(restaurant) } });
  },

  async startReceiverDay(ctx) {
    const restaurant = await getReceiverScopedRestaurant(ctx, strapi);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    const body = ctx.request.body?.data ?? {};
    if (!isValidBusinessDate(body.date)) return ctx.badRequest('A valid date (YYYY-MM-DD) is required.');
    if (body.openedAt != null && !isValidIsoDate(body.openedAt)) return ctx.badRequest('openedAt must be an ISO date string.');

    const sessions = receiverDaySessionList(restaurant);
    const openSession = [...sessions].reverse().find((session) => session?.date === body.date && session?.status === 'open');
    if (openSession) return ctx.send({ data: { session: openSession, sessions } });

    const session = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: body.date,
      status: 'open',
      openedAt: body.openedAt ?? new Date().toISOString(),
      closedAt: null,
      summary: null,
    };
    const nextSessions = [...sessions, session].slice(-365);
    await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: { receiverDaySessions: nextSessions },
    });
    return ctx.send({ data: { session, sessions: nextSessions } });
  },

  async closeReceiverDay(ctx) {
    const restaurant = await getReceiverScopedRestaurant(ctx, strapi);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    const body = ctx.request.body?.data ?? {};
    const summary = body.summary;
    if (!isValidBusinessDate(body.date)) return ctx.badRequest('A valid date (YYYY-MM-DD) is required.');
    if (body.openedAt != null && !isValidIsoDate(body.openedAt)) return ctx.badRequest('openedAt must be an ISO date string.');
    if (!summary || !Number.isFinite(Number(summary.revenue)) || !Number.isFinite(Number(summary.orderCount))) {
      return ctx.badRequest('A valid analytics summary is required.');
    }

    const sessions = receiverDaySessionList(restaurant);
    const dateSessions = sessions.filter((session) => session?.date === body.date);
    const closedSessions = dateSessions
      .filter((session) => session?.status === 'closed')
      .sort((a, b) => String(a?.closedAt ?? '').localeCompare(String(b?.closedAt ?? '')));
    const latestClosedSession = closedSessions[closedSessions.length - 1] ?? null;
    const legacyOpenSession = [...dateSessions].reverse().find((session) => session?.status === 'open') ?? null;
    const currentPhase = closedSessions.reduce((phase, session, index) => {
      const storedPhase = Number(session?.phase);
      return Math.max(phase, Number.isInteger(storedPhase) && storedPhase > 0 ? storedPhase : index + 1);
    }, 0) + 1;
    const openedAt = legacyOpenSession?.openedAt
      ?? latestClosedSession?.closedAt
      ?? body.openedAt
      ?? new Date(`${body.date}T00:00:00.000Z`).toISOString();

    const closedSession = {
      id: legacyOpenSession?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: 'closed',
      phase: currentPhase,
      date: body.date,
      openedAt,
      closedAt: new Date().toISOString(),
      summary: {
        revenue: Math.max(0, Number(summary.revenue)),
        orderCount: Math.max(0, Math.floor(Number(summary.orderCount))),
        paidRevenue: Math.max(0, Number(summary.paidRevenue) || 0),
        unpaidRevenue: Math.max(0, Number(summary.unpaidRevenue) || 0),
        averageOrder: Math.max(0, Number(summary.averageOrder) || 0),
        currency: typeof summary.currency === 'string' ? summary.currency.slice(0, 8) : 'EUR',
      },
    };
    const nextSessions = sessions
      .filter((session) => !(session?.date === body.date && session?.status === 'open'))
      .concat(closedSession)
      .slice(-1000);
    await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: { receiverDaySessions: nextSessions },
    });
    return ctx.send({ data: { session: closedSession, sessions: nextSessions } });
  },

  async debugClearBookings(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const bookings = await strapiInstance.documents('api::booking.booking').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const b of bookings) {
      await strapiInstance.documents('api::booking.booking').delete({ documentId: b.documentId });
    }
    const customerOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const order of customerOrders) {
      await strapiInstance.documents('api::customer-order.customer-order').delete({ documentId: order.documentId });
    }
    return ctx.send({ deleted: bookings.length + customerOrders.length });
  },

  async debugClearCustomers(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const customers = await strapiInstance.documents('api::customer.customer').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const c of customers) {
      await strapiInstance.documents('api::customer.customer').delete({ documentId: c.documentId });
    }
    return ctx.send({ deleted: customers.length });
  },

  async debugClearAutoLayouts(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const layouts = await strapiInstance.documents('api::floor-plan-layout.floor-plan-layout').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        autoGenerated: { $eq: true },
      },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const l of layouts) {
      await strapiInstance.documents('api::floor-plan-layout.floor-plan-layout').delete({ documentId: l.documentId });
    }
    return ctx.send({ deleted: layouts.length });
  },

  async debugClearPOSOrders(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const orders = await strapiInstance.documents('api::pos-order.pos-order').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        status: { $notIn: ['voided', 'closed'] },
      },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    const now = new Date().toISOString();
    for (const o of orders) {
      await strapiInstance.documents('api::pos-order.pos-order').update({
        documentId: o.documentId,
        data: { status: 'voided', closedAt: now },
      });
    }
    return ctx.send({ deleted: orders.length });
  },

  async debugClearPOSOrderHistory(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const orders = await strapiInstance.documents('api::pos-order.pos-order').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 5000 },
    });
    for (const o of orders) {
      await strapiInstance.documents('api::pos-order.pos-order').delete({ documentId: o.documentId });
    }
    return ctx.send({ deleted: orders.length });
  },

  async debugClearMenu(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const items = await strapiInstance.documents('api::menu-item.menu-item').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 5000 },
    });
    const itemIds = items.map((i: any) => i.documentId);

    let variantCount = 0;
    let modifierCount = 0;
    if (itemIds.length > 0) {
      const variants = await strapiInstance.documents('api::menu-item-variant.menu-item-variant').findMany({
        filters: { menuItem: { documentId: { $in: itemIds } } },
        fields: ['documentId'],
        pagination: { pageSize: 5000 },
      });
      for (const v of variants) {
        await strapiInstance.documents('api::menu-item-variant.menu-item-variant').delete({ documentId: v.documentId });
      }
      variantCount = variants.length;

      const modifiers = await strapiInstance.documents('api::menu-modifier.menu-modifier').findMany({
        filters: { menuItem: { documentId: { $in: itemIds } } },
        fields: ['documentId'],
        pagination: { pageSize: 5000 },
      });
      for (const m of modifiers) {
        await strapiInstance.documents('api::menu-modifier.menu-modifier').delete({ documentId: m.documentId });
      }
      modifierCount = modifiers.length;
    }

    for (const i of items) {
      await strapiInstance.documents('api::menu-item.menu-item').delete({ documentId: i.documentId });
    }

    const categories = await strapiInstance.documents('api::menu-category.menu-category').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const c of categories) {
      await strapiInstance.documents('api::menu-category.menu-category').delete({ documentId: c.documentId });
    }

    return ctx.send({
      deleted: items.length + variantCount + modifierCount + categories.length,
      items: items.length,
      variants: variantCount,
      modifiers: modifierCount,
      categories: categories.length,
    });
  },

  async debugClearCustomerOrders(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const orders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 5000 },
    });
    const orderIds = orders.map((o: any) => o.documentId);

    let preOrderItemCount = 0;
    if (orderIds.length > 0) {
      const preOrderItems = await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').findMany({
        filters: { customerOrder: { documentId: { $in: orderIds } } },
        fields: ['documentId'],
        pagination: { pageSize: 10000 },
      });
      for (const p of preOrderItems) {
        await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').delete({ documentId: p.documentId });
      }
      preOrderItemCount = preOrderItems.length;
    }

    for (const o of orders) {
      await strapiInstance.documents('api::customer-order.customer-order').delete({ documentId: o.documentId });
    }

    return ctx.send({
      deleted: orders.length + preOrderItemCount,
      orders: orders.length,
      preOrderItems: preOrderItemCount,
    });
  },

  async getTicketLogo(ctx) {
    const { documentId } = ctx.params;
    if (!documentId) return ctx.badRequest('documentId required');

    const restaurant = await (strapi as any).documents('api::restaurant.restaurant').findOne({
      documentId,
      populate: { ticketLogo: true, bookingPageConfig: { populate: { logo: true } } },
    });
    // The portal logo is the restaurant's current branding and must win over a
    // legacy ticketLogo (which may have been copied from a template restaurant).
    const logo = restaurant?.bookingPageConfig?.logo ?? restaurant?.ticketLogo;
    if (!logo) return ctx.notFound('No restaurant logo');

    let buffer: Buffer | null = null;

    try {
      if (logo.url?.startsWith('http')) {
        const res = await fetch(logo.url);
        if (!res.ok) return ctx.internalServerError('Could not fetch logo');
        buffer = Buffer.from(await res.arrayBuffer());
      } else if (logo.url) {
        const filePath = path.join((strapi as any).dirs.static.public, logo.url);
        buffer = await fs.readFile(filePath);
      }
    } catch (err) {
      strapi.log.warn(`getTicketLogo: failed to read source: ${err}`);
      return ctx.internalServerError('Could not read logo file');
    }
    if (!buffer) return ctx.notFound('Logo file missing');

    // Flatten transparency on white, resize for thermal printer (≤384px wide
    // for 58mm), output as JPEG so the printer treats blank pixels as white.
    const processed = await sharp(buffer)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .resize({ width: 384, withoutEnlargement: true, fit: 'inside' })
      .jpeg({ quality: 90 })
      .toBuffer();

    ctx.set('Content-Type', 'image/jpeg');
    ctx.set('Cache-Control', 'public, max-age=300');
    ctx.body = processed;
  },

  async findMeUsage(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId', 'plan', 'sheAnswersTestCallsUsed'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const plan: Plan = restaurant.plan ?? 'free';
    const limits = PLAN_LIMITS[plan];
    const { manual, customerPage } = await getMonthlyBookingCounts(strapiInstance, restaurant.documentId);

    const now = new Date();
    return ctx.send({
      data: {
        plan,
        currentPeriod: {
          year: now.getUTCFullYear(),
          month: now.getUTCMonth() + 1,
        },
        usage: {
          manualBookings: {
            used: manual,
            limit: limits.monthlyManualBookings === Infinity ? null : limits.monthlyManualBookings,
          },
          customerPageBookings: {
            used: customerPage,
            limit: limits.monthlyCustomerPageBookings === Infinity ? null : limits.monthlyCustomerPageBookings,
          },
          sheAnswersTestCalls: {
            used: restaurant.sheAnswersTestCallsUsed ?? 0,
            limit: limits.sheAnswersTestCalls === Infinity ? null : limits.sheAnswersTestCalls,
          },
        },
        features: {
          phoneNumberAllowed: limits.phoneNumberAllowed,
          whatsappAllowed: limits.whatsappAllowed,
          sheAnswersMonthlyCallCap: limits.sheAnswersMonthlyCallCap === Infinity ? null : limits.sheAnswersMonthlyCallCap,
          posEnabled: limits.posEnabled,
        },
      },
    });
  },
}));
