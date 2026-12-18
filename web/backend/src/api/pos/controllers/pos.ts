import { PLAN_LIMITS } from '../../../utils/planLimits';
import { buildEndOfDayReport, buildShiftReport, buildItemSalesReport } from '../../../utils/posReports';
import { effectiveMenuItemBasePrice } from '../../../utils/menuItemPromotion';
import crypto from 'node:crypto';

// ── PAN guard: reject if gatewayRef looks like a raw card number ──────────────
const PAN_PATTERN = /^\d{13,19}$/;
const DIETARY_TAG_UID = 'api::dietary-tag.dietary-tag' as any;
const COUPON_UID = 'api::coupon.coupon' as any;
const POS_EXPENSE_UID = 'api::pos-expense.pos-expense' as any;
const imouTokenCache = new Map<string, { token: string; expiresAt: number }>();
const staffSignInAttempts = new Map<string, { count: number; resetAt: number }>();

function imouHost(dataCenter: unknown) {
  const dc = String(dataCenter ?? '').trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(dc)) throw new Error('Invalid Imou data center');
  return `https://openapi-${dc}.easy4ip.com`;
}

function imouPayload(appId: string, appSecret: string, params: Record<string, unknown>) {
  const time = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID();
  const password = crypto.createHash('sha256').update(appSecret).digest('hex');
  const source = `time:${time},nonce:${nonce},appSecret:${appSecret}`;
  const sign = crypto.createHmac('sha256', password).update(source).digest('base64');
  return { system: { ver: '1.0', appId, sign, time, nonce }, id: crypto.randomUUID(), params };
}

async function imouCall(config: any, method: string, params: Record<string, unknown>) {
  const response = await fetch(`${imouHost(config.imouDataCenter)}/openapi/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(imouPayload(config.imouAppId, config.imouAppSecret, params)) });
  const body: any = await response.json().catch(() => null);
  if (!response.ok || body?.result?.code !== '0') throw new Error(body?.result?.msg || `Imou ${method} failed`);
  return body.result.data;
}

async function imouConfig(strapiInstance: any, documentId: string) {
  const config = await strapiInstance.documents('api::restaurant.restaurant').findOne({ documentId, fields: ['documentId', 'imouAppId', 'imouAppSecret', 'imouDataCenter', 'imouCameraDeviceId', 'imouCameraChannelId', 'imouCameraName'] });
  if (!config?.imouAppId || !config?.imouAppSecret || !config?.imouDataCenter) throw new Error('Configure Imou App ID, App Secret, and data center first');
  return config;
}

async function imouToken(config: any) {
  const cached = imouTokenCache.get(config.imouAppId);
  if (cached && cached.expiresAt > Date.now() + 5 * 60_000) return cached.token;
  const data: any = await imouCall(config, 'accessToken', {});
  imouTokenCache.set(config.imouAppId, { token: data.accessToken, expiresAt: Date.now() + Math.max(60, Number(data.expireTime) || 259200) * 1000 });
  return data.accessToken;
}

// ── State machine: valid transitions ─────────────────────────────────────────
const VALID_TRANSITIONS: Record<string, string[]> = {
  open: ['sent', 'voided'],
  sent: ['partially_paid', 'paid', 'voided'],
  partially_paid: ['paid', 'voided'],
  paid: ['closed'],
  voided: [],
  closed: [],
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function selectedOptionTotal(selectedOptions: unknown): number {
  if (!Array.isArray(selectedOptions)) return 0;
  return selectedOptions.reduce((sum, option: any) => {
    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const priceDelta = Number(option?.priceDelta ?? 0);
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0);
  }, 0);
}

function toMoneyNumber(value: unknown): number {
  const numberValue = Number(value ?? 0);
  return Number.isFinite(numberValue) ? Math.round(numberValue * 100) / 100 : 0;
}

function strictExpenseAmount(value: unknown): number | null {
  const text = String(value ?? '').trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const amount = Number(text.replace(',', '.'));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function terminalIdentity(ctx: any) {
  const requestedId = String(ctx.request.body?.terminalId ?? ctx.query?.terminalId ?? '').trim();
  const requestedName = String(ctx.request.body?.terminalName ?? '').trim();
  return {
    id: String(ctx.state.posDevice?.documentId ?? requestedId).trim() || null,
    name: String(ctx.state.posDevice?.deviceName ?? requestedName).trim() || null,
    prefix: String(ctx.state.posDevice?.sequencePrefix ?? ctx.request.body?.sequencePrefix ?? '').trim() || null,
  };
}

function requireCashierPermission(ctx: any, permission: string) {
  if (!ctx.state.posDevice) return true;
  const configured = ctx.state.posDevice.cashierPermissions;
  // Devices configured before granular expense permissions used expenses.manage
  // for all writes. Preserve that behavior until an admin saves access v2.
  if (permission === 'expenses.create' && Number(ctx.state.posDevice.cashierAccessVersion ?? 1) < 2 && configured?.includes('expenses.manage')) return true;
  if (!Array.isArray(configured) || configured.includes(permission)) return true;
  ctx.forbidden(`This POS is not allowed to perform '${permission}'.`);
  return false;
}

async function assertPosEnabled(ctx: any, strapiInstance: any) {
  const deviceRestaurantId = ctx.state.posDevice?.restaurantId;
  const restaurants = await strapiInstance
    .documents('api::restaurant.restaurant')
    .findMany({
      filters: deviceRestaurantId
        ? { documentId: { $eq: deviceRestaurantId } }
        : { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId', 'plan', 'featurePOS', 'timezoneId', 'posNumberingEnabled', 'posNumberingMode', 'productionSettings', 'sheAnswersTargetPosDeviceId'],
      pagination: { pageSize: 1 },
    });
  const restaurant = restaurants?.[0];
  if (!restaurant) {
    ctx.notFound('Restaurant not found');
    return null;
  }
  const planAllowed = PLAN_LIMITS[restaurant.plan as keyof typeof PLAN_LIMITS]?.posEnabled ?? false;
  if (!planAllowed && !restaurant.featurePOS) {
    ctx.forbidden('POS requires a Pro or Enterprise plan.');
    return null;
  }
  return restaurant;
}

// Menu management (categories, items, availability, scan, bulk import) does not
// require POS to be enabled — restaurants on Free or with featurePOS=false can
// still maintain their menu, e.g. for a customer-page collection flow only.
async function assertMenuAccess(ctx: any, strapiInstance: any) {
  const deviceRestaurantId = ctx.state.posDevice?.restaurantId;
  const restaurants = await strapiInstance
    .documents('api::restaurant.restaurant')
    .findMany({
      filters: deviceRestaurantId
        ? { documentId: { $eq: deviceRestaurantId } }
        : { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
  const restaurant = restaurants?.[0];
  if (!restaurant) {
    ctx.notFound('Restaurant not found');
    return null;
  }
  return restaurant;
}

async function writeAuditLog(
  strapiInstance: any,
  restaurantDocumentId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  beforeState: unknown,
  afterState: unknown,
  terminalId?: string,
) {
  try {
    await strapiInstance.documents('api::pos-audit-log.pos-audit-log').create({
      data: {
        action,
        entityType,
        entityId: entityId ?? '',
        beforeState: beforeState ?? null,
        afterState: afterState ?? null,
        terminalId: terminalId ?? null,
        occurredAt: new Date().toISOString(),
        restaurant: restaurantDocumentId,
      },
    });
  } catch (err: any) {
    strapiInstance.log.warn('POS audit log write failed:', err?.message);
  }
}

function computeOrderTotals(order: any) {
  const items = (order.orderItems ?? []).filter((i: any) => i.status !== 'voided');
  let subtotal = 0;
  for (const item of items) {
    const qty = Number(item.quantity ?? 1);
    const price = parseFloat(item.unitPrice ?? '0');
    subtotal += qty * price;
  }
  const payments = (order.payments ?? []).filter((p: any) => p.status === 'completed');
  let totalPaid = 0;
  for (const p of payments) {
    totalPaid += parseFloat(p.amount ?? '0');
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    subtotal: round(subtotal),
    totalPaid: round(totalPaid),
    balance: round(Math.max(0, subtotal - totalPaid)),
  };
}

function restaurantDate(value: Date, timezoneId?: string | null) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezoneId || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(value)
}

async function latestDaySession(strapiInstance: any, restaurantDocumentId: string) {
  const sessions = await strapiInstance.documents('api::pos-day-session.pos-day-session').findMany({
    filters: { restaurant: { documentId: { $eq: restaurantDocumentId } } },
    sort: ['openedAt:desc', 'createdAt:desc'], pagination: { pageSize: 1 },
  });
  return sessions?.[0] ?? null;
}

async function nextOrderNumber(strapiInstance: any, restaurant: any, session: any, terminal: { id: string | null; prefix?: string | null }) {
  const date = restaurantDate(new Date(session.openedAt), restaurant?.timezoneId);
  if (restaurant.posNumberingEnabled === false) return { orderNumber: null, orderNumberDate: date, orderLabel: null };
  const perTerminal = restaurant.posNumberingMode === 'per_terminal';
  const recent = await strapiInstance.documents('api::pos-order.pos-order').findMany({
    filters: {
      restaurant: { documentId: { $eq: restaurant.documentId } },
      // Slot orders can be created offline and synchronized after their day
      // session context changes. The persisted business date is the stable
      // scope for the customer-facing sequence across every slot.
      orderNumberDate: { $eq: date },
      ...(perTerminal && terminal.id ? { terminalId: { $eq: terminal.id } } : {}),
    },
    fields: ['orderNumber'], sort: ['orderNumber:desc'], pagination: { pageSize: 1 },
  });
  // External SheAnswers orders share the same visible sequence. Include their
  // persisted numbers so a later manual submission cannot reuse one assigned
  // while the draft was still open.
  const externalOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
    filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, date: { $eq: date } },
    fields: ['metadata'], pagination: { pageSize: 10000 },
  });
  const externalMax = (externalOrders ?? []).reduce((max: number, order: any) => {
    const value = Number(order?.metadata?.posOrderNumber);
    return Number.isInteger(value) && value > max ? value : max;
  }, 0);
  const orderNumber = Math.max(Number(recent?.[0]?.orderNumber ?? 0), externalMax) + 1;
  const prefix = perTerminal ? String(terminal.prefix ?? '').trim().toUpperCase() : '';
  return { orderNumber, orderNumberDate: date, orderLabel: `${prefix}${orderNumber}` };
}

async function applyOrderSequenceToSplitGroup(strapiInstance: any, order: any, sequence: any) {
  if (!order?.splitGroupId) return;
  const group = await strapiInstance.documents('api::pos-order.pos-order').findMany({
    filters: { splitGroupId: { $eq: order.splitGroupId } },
    fields: ['documentId'], pagination: { pageSize: 100 },
  });
  for (const member of group ?? []) {
    await strapiInstance.documents('api::pos-order.pos-order').update({ documentId: member.documentId, data: sequence });
  }
}

function normalizeCouponCode(input: unknown) {
  return String(input ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function nullableDate(value: unknown) {
  const text = String(value ?? '').trim();
  return text ? text : null;
}

function couponPayload(body: any) {
  const code = normalizeCouponCode(body.code);
  const discountType = ['percentage', 'fixed_amount', 'free_delivery'].includes(body.discountType)
    ? body.discountType
    : 'percentage';
  const appliesToFulfillment = ['all', 'pickup', 'delivery'].includes(body.appliesToFulfillment)
    ? body.appliesToFulfillment
    : 'all';
  const appliesToMenu = ['all', 'categories', 'items'].includes(body.appliesToMenu)
    ? body.appliesToMenu
    : 'all';
  const menuCategoryDocumentIds = Array.isArray(body.menuCategoryDocumentIds)
    ? body.menuCategoryDocumentIds.map((id: unknown) => String(id).trim()).filter(Boolean)
    : [];
  const menuItemDocumentIds = Array.isArray(body.menuItemDocumentIds)
    ? body.menuItemDocumentIds.map((id: unknown) => String(id).trim()).filter(Boolean)
    : [];

  return {
    code,
    name: String(body.name ?? '').trim() || code,
    active: body.active !== false,
    discountType,
    discountValue: Math.max(0, Number(body.discountValue ?? 0) || 0),
    minimumSubtotal: Math.max(0, Number(body.minimumSubtotal ?? 0) || 0),
    maximumDiscount:
      body.maximumDiscount === '' || body.maximumDiscount == null
        ? null
        : Math.max(0, Number(body.maximumDiscount) || 0),
    startsAt: nullableDate(body.startsAt),
    endsAt: nullableDate(body.endsAt),
    usageLimit:
      body.usageLimit === '' || body.usageLimit == null
        ? null
        : Math.max(0, Math.floor(Number(body.usageLimit) || 0)),
    appliesToFulfillment,
    appliesToMenu,
    menuCategoryDocumentIds,
    menuItemDocumentIds,
  };
}

async function assertCouponTargets(
  strapiInstance: any,
  restaurantDocumentId: string,
  appliesToMenu: string,
  categoryIds: string[],
  itemIds: string[],
) {
  if (appliesToMenu === 'categories') {
    if (categoryIds.length === 0) return { error: 'Select at least one category.' };
    const categories = await strapiInstance.documents('api::menu-category.menu-category').findMany({
      filters: {
        documentId: { $in: categoryIds },
        restaurant: { documentId: { $eq: restaurantDocumentId } },
      },
      fields: ['documentId'],
      pagination: { pageSize: 500 },
    });
    if ((categories ?? []).length !== new Set(categoryIds).size) {
      return { error: 'One or more categories do not belong to your restaurant.' };
    }
    return { menuCategories: categoryIds, menuItems: [] };
  }

  if (appliesToMenu === 'items') {
    if (itemIds.length === 0) return { error: 'Select at least one item.' };
    const items = await strapiInstance.documents('api::menu-item.menu-item').findMany({
      filters: {
        documentId: { $in: itemIds },
        restaurant: { documentId: { $eq: restaurantDocumentId } },
        deleted: { $ne: true },
      },
      fields: ['documentId'],
      pagination: { pageSize: 500 },
    });
    if ((items ?? []).length !== new Set(itemIds).size) {
      return { error: 'One or more items do not belong to your restaurant.' };
    }
    return { menuCategories: [], menuItems: itemIds };
  }

  return { menuCategories: [], menuItems: [] };
}

// ── Handlers ─────────────────────────────────────────────────────────────────

export default {
  async currentDevice(ctx: any) {
    if (!ctx.state.posDevice) return ctx.send({ data: null });
    return ctx.send({ data: { documentId: ctx.state.posDevice.documentId, deviceName: ctx.state.posDevice.deviceName, sequencePrefix: ctx.state.posDevice.sequencePrefix, posType: ctx.state.posDevice.posType, slotSettings: ctx.state.posDevice.slotSettings, cashierPermissions: ctx.state.posDevice.cashierPermissions, cashierAccessVersion: ctx.state.posDevice.cashierAccessVersion, visibleOrderLimit: ctx.state.posDevice.visibleOrderLimit ?? 50, trackCovers: ctx.state.posDevice.trackCovers !== false, expenseCategories: ctx.state.posDevice.expenseCategories, staffRequired: ctx.state.posDevice.staffRequired } });
  },
  async listDeviceCommands(ctx: any) {
    if (!ctx.state.posDevice) return ctx.forbidden();
    const device: any = await strapi.documents('api::pos-device.pos-device' as any).findOne({ documentId: ctx.state.posDevice.documentId, fields: ['pendingCommands'] });
    return ctx.send({ data: Array.isArray(device?.pendingCommands) ? device.pendingCommands : [] });
  },
  async acknowledgeDeviceCommand(ctx: any) {
    if (!ctx.state.posDevice) return ctx.forbidden();
    const device: any = await strapi.documents('api::pos-device.pos-device' as any).findOne({ documentId: ctx.state.posDevice.documentId, fields: ['pendingCommands'] });
    const pending = (Array.isArray(device?.pendingCommands) ? device.pendingCommands : []).filter((entry: any) => String(entry.id) !== String(ctx.params.id));
    await strapi.documents('api::pos-device.pos-device' as any).update({ documentId: ctx.state.posDevice.documentId, data: { pendingCommands: pending } as any });
    return ctx.send({ data: { acknowledged: true } });
  },
  async signInStaff(ctx: any) {
    if (!ctx.state.posDevice) return ctx.forbidden();
    const attemptKey = `${ctx.state.posDevice.documentId}:${ctx.request.ip ?? 'device'}`;
    const now = Date.now();
    const attempts = staffSignInAttempts.get(attemptKey);
    if (attempts && attempts.resetAt > now && attempts.count >= 8) return ctx.tooManyRequests('Too many incorrect codes. Wait one minute and try again.');
    if (!attempts || attempts.resetAt <= now) staffSignInAttempts.set(attemptKey, { count: 0, resetAt: now + 60_000 });
    const value = String(ctx.request.body?.code ?? ctx.request.body?.badgeId ?? '').trim();
    if (!value) return ctx.badRequest('Enter a staff code.');
    const device: any = await strapi.documents('api::pos-device.pos-device' as any).findOne({ documentId: ctx.state.posDevice.documentId, fields: ['staffAccess'] });
    const digest = crypto.createHash('sha256').update(`${device.documentId}:${process.env.APP_KEYS ?? process.env.JWT_SECRET ?? 'ordevo'}:${value}`).digest('hex');
    const mode = ctx.request.body?.badgeId ? 'badgeHash' : 'codeHash';
    const staff = (Array.isArray(device.staffAccess) ? device.staffAccess : []).find((entry: any) => entry.enabled !== false && entry[mode] === digest);
    if (!staff) {
      const current = staffSignInAttempts.get(attemptKey)!;
      current.count += 1;
      staffSignInAttempts.set(attemptKey, current);
      return ctx.unauthorized('Invalid or disabled staff credential.');
    }
    staffSignInAttempts.delete(attemptKey);
    return ctx.send({ data: { id: staff.id, name: staff.name, role: staff.role ?? 'waiter' } });
  },
  // GET /pos/menu-order
  async getMenuOrder(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const [categories, items] = await Promise.all([
      strapi.documents('api::menu-category.menu-category').findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        fields: ['documentId', 'name', 'sortOrder'],
        sort: ['sortOrder:asc', 'name:asc'],
        pagination: { page: 1, pageSize: 1000 },
      }),
      strapi.documents('api::menu-item.menu-item').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          deleted: { $ne: true },
        },
        fields: ['documentId', 'name', 'sortOrder', 'orderRole'] as any,
        populate: { category: { fields: ['documentId', 'name'] } },
        sort: ['sortOrder:asc', 'name:asc'],
        pagination: { page: 1, pageSize: 1000 },
      }),
    ]);

    return ctx.send({
      data: {
        categories: (categories ?? []).map((category: any) => ({
          documentId: category.documentId,
          name: category.name,
          sortOrder: Number(category.sortOrder ?? 0),
        })),
        items: (items ?? []).map((item: any) => ({
          documentId: item.documentId,
          name: item.name,
          sortOrder: Number(item.sortOrder ?? 0),
          orderRole: item.orderRole ?? 'standalone',
          categoryDocumentId: item.category?.documentId ?? null,
          categoryName: item.category?.name ?? 'Uncategorized',
        })),
      },
    });
  },

  // PUT /pos/menu-order
  async saveMenuOrder(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const categoryDocumentIds = body.categoryDocumentIds;
    const itemDocumentIds = body.itemDocumentIds;
    if (!Array.isArray(categoryDocumentIds) || !Array.isArray(itemDocumentIds)) {
      return ctx.badRequest('categoryDocumentIds and itemDocumentIds must be arrays.');
    }

    const normalizeIds = (input: unknown[]) => input.map((id) => String(id ?? '').trim()).filter(Boolean);
    const categoryIds = normalizeIds(categoryDocumentIds);
    const itemIds = normalizeIds(itemDocumentIds);
    if (new Set(categoryIds).size !== categoryIds.length || new Set(itemIds).size !== itemIds.length) {
      return ctx.badRequest('Menu order contains duplicate document IDs.');
    }

    const [categories, items] = await Promise.all([
      strapi.documents('api::menu-category.menu-category').findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        fields: ['documentId'],
        pagination: { page: 1, pageSize: 1000 },
      }),
      strapi.documents('api::menu-item.menu-item').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          deleted: { $ne: true },
        },
        fields: ['documentId'],
        pagination: { page: 1, pageSize: 1000 },
      }),
    ]);

    const isExactOrder = (submittedIds: string[], records: any[]) => {
      const ownedIds = new Set((records ?? []).map((record: any) => String(record.documentId)));
      return submittedIds.length === ownedIds.size && submittedIds.every((id) => ownedIds.has(id));
    };
    if (!isExactOrder(categoryIds, categories) || !isExactOrder(itemIds, items)) {
      return ctx.badRequest('Menu order must include every current category and menu item exactly once.');
    }

    const writes = [
      ...categoryIds.map((documentId, index) => () => strapi.documents('api::menu-category.menu-category').update({
        documentId,
        data: { sortOrder: (index + 1) * 10 },
      })),
      ...itemIds.map((documentId, index) => () => strapi.documents('api::menu-item.menu-item').update({
        documentId,
        data: { sortOrder: (index + 1) * 10 },
      })),
    ];
    for (let offset = 0; offset < writes.length; offset += 25) {
      await Promise.all(writes.slice(offset, offset + 25).map((write) => write()));
    }

    return ctx.send({ data: { saved: true } });
  },

  // GET /pos/orders
  async listOrders(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const page = Number(ctx.query?.pagination?.page ?? ctx.query?.page ?? 1);
    const configuredLimit = ctx.state.posDevice ? Math.min(1000, Math.max(1, Number(ctx.state.posDevice.visibleOrderLimit) || 50)) : 10000;
    const pageSize = Math.min(configuredLimit, Number(ctx.query?.pagination?.pageSize ?? ctx.query?.pageSize ?? 200));

    const filters: any = { restaurant: { documentId: { $eq: restaurant.documentId } } };

    // Apply optional filters passed from query params
    const qFilters = ctx.query?.filters ?? {};
    if (qFilters.openedAt) {
      filters.openedAt = qFilters.openedAt;
    }
    if (qFilters.booking?.documentId) {
      filters.booking = { documentId: qFilters.booking.documentId };
    }
    if (qFilters.status) {
      filters.status = qFilters.status;
    }
    const requestedTerminalId = ctx.state.posDevice?.documentId ?? ctx.query?.terminalId;
    if (requestedTerminalId) {
      filters.terminalId = { $eq: String(requestedTerminalId) };
    }

    const orders = await strapi.documents('api::pos-order.pos-order').findMany({
      filters,
      populate: {
        orderItems: { populate: { menuItem: true, variant: true } },
        payments: true,
        table: true,
        booking: { fields: ['documentId', 'date', 'time', 'people'], populate: { bookingTables: { populate: { table: { fields: ['documentId', 'name'] } } } } },
      },
      sort: ['openedAt:desc'],
      pagination: { page, pageSize },
    });

    return ctx.send({ data: orders });
  },

  // GET /pos/production-board
  // Shared production allocations are the source of truth for externally
  // created orders. This endpoint deliberately sits behind POS device scope.
  async productionBoard(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const date = String(ctx.query?.date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ctx.badRequest('date must be YYYY-MM-DD');
    const destinationKey = String(restaurant.productionSettings?.destinationKey ?? 'default');
    const allocations = await strapi.documents('api::production-allocation.production-allocation' as any).findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        operationalBusinessDate: { $eq: date },
        productionDestinationKey: { $eq: destinationKey },
        $or: [
          { targetPosDeviceId: { $null: true } },
          { targetPosDeviceId: { $eq: String(ctx.state.posDevice?.documentId ?? '') } },
        ],
      },
      populate: {
        customerOrder: { populate: { guest: true, preOrderItems: { populate: { menuItem: true, variant: true } } } },
        posOrder: { populate: { orderItems: { populate: { menuItem: true, variant: true } } } },
      },
      sort: ['slotStartAt:asc', 'createdAt:asc'],
      pagination: { pageSize: 10000 },
    } as any);

    // Slot-driven terminals must also show scheduled orders created outside the
    // POS (SheAnswers, web booking, etc.). Older restaurants may not have shared
    // productionSettings enabled, so those orders do not have persisted
    // production-allocation rows. Return read-compatible virtual allocations for
    // them instead of making operators search the Orders page.
    const allocatedCustomerOrderIds = new Set(
      (allocations ?? []).map((allocation: any) => String(allocation.customerOrder?.documentId ?? '')),
    );
    const externalOrders = await strapi.documents('api::customer-order.customer-order' as any).findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        date: { $eq: date },
        ...(restaurant.sheAnswersTargetPosDeviceId && String(ctx.state.posDevice?.documentId ?? '') !== String(restaurant.sheAnswersTargetPosDeviceId)
          ? { source: { $ne: 'she_answers' } }
          : {}),
      },
      populate: {
        guest: true,
        preOrderItems: { populate: { menuItem: true, variant: true } },
      },
      sort: ['time:asc', 'createdAt:asc'],
      pagination: { pageSize: 10000 },
    } as any);
    const nativeOrders = await strapi.documents('api::pos-order.pos-order' as any).findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, orderNumberDate: { $eq: date } },
      fields: ['orderNumber'], sort: ['orderNumber:desc'], pagination: { pageSize: 1 },
    } as any);
    let nextExternalNumber = Number(nativeOrders?.[0]?.orderNumber ?? 0) + 1;
    for (const order of (externalOrders ?? []).slice().sort((a: any, b: any) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))) {
      if (!order.time || order.status === 'canceled') continue;
      const metadata = order.metadata && typeof order.metadata === 'object' ? order.metadata : {};
      const existingNumber = Number(metadata.posOrderNumber);
      if (!Number.isInteger(existingNumber) || existingNumber <= 0) {
        metadata.posOrderNumber = nextExternalNumber++;
        await strapi.documents('api::customer-order.customer-order' as any).update({ documentId: order.documentId, data: { metadata } });
        order.metadata = metadata;
      } else nextExternalNumber = Math.max(nextExternalNumber, existingNumber + 1);
    }
    const slotSettings = ctx.state.posDevice?.slotSettings ?? {};
    const itemWeights = slotSettings.itemWeights ?? {};
    const variantWeights = slotSettings.variantWeights ?? {};
    const virtualAllocations = (externalOrders ?? [])
      .filter((order: any) => order.time && order.status !== 'canceled' && !allocatedCustomerOrderIds.has(String(order.documentId)))
      .map((order: any) => {
        const time = String(order.time).slice(0, 5);
        const items = (order.preOrderItems ?? []).map((item: any) => {
          const itemId = String(item.menuItem?.documentId ?? '');
          const variantId = String(item.variant?.documentId ?? '');
          const configured = variantId && variantWeights[variantId] != null
            ? variantWeights[variantId]
            : itemWeights[itemId];
          const quantity = Math.max(1, Number(item.quantity) || 1);
          const capacityUnits = Math.max(0, Number(configured ?? item.menuItem?.productionWeight ?? 1)) * quantity;
          return {
            menuItemDocumentId: itemId,
            variantDocumentId: variantId || null,
            menuItemName: item.menuItem?.name ?? 'Item',
            variantName: item.variant?.name ?? null,
            quantity,
            capacityUnits,
          };
        });
        return {
          documentId: `external-${order.documentId}`,
          restaurant: { documentId: restaurant.documentId },
          customerOrder: { ...order, documentId: String(order.metadata?.posOrderNumber ?? order.documentId) },
          productionDestinationKey: destinationKey,
          operationalBusinessDate: date,
          slotKey: `${date}|${time}`,
          slotStartAt: order.dateTime ?? `${date}T${time}:00.000Z`,
          slotEndAt: order.endDateTime ?? `${date}T${time}:00.000Z`,
          allocatedItems: items,
          capacityUnits: items.reduce((sum: number, item: any) => sum + item.capacityUnits, 0),
          status: 'planned',
          virtual: true,
        };
      });
    return ctx.send({ data: [...(allocations ?? []), ...virtualAllocations], productionSettings: restaurant.productionSettings ?? null });
  },

  async updateProductionAllocationStatus(ctx: any) {
    // Production status changes are an order-edit/kitchen operation. Use the
    // existing default permission so enrolled POS devices do not receive a
    // 403 merely because they predate the production-board feature.
    if (!requireCashierPermission(ctx, 'orders.edit')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const nextStatus = String(ctx.request.body?.status ?? '').trim();
    const allowed = ['planned', 'preparing', 'partially_prepared', 'prepared', 'ready', 'cancelled'];
    if (!allowed.includes(nextStatus)) return ctx.badRequest('Invalid production status');
    const allocation: any = await strapi.documents('api::production-allocation.production-allocation' as any).findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    });
    if (!allocation) return ctx.notFound('Production allocation not found');
    if (allocation.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    const updated = await strapi.documents('api::production-allocation.production-allocation' as any).update({
      documentId: ctx.params.id,
      data: { status: nextStatus, ...(nextStatus === 'ready' || nextStatus === 'prepared' ? { preparedAt: new Date().toISOString() } : {}) } as any,
    });
    const io = (strapi as any).io;
    if (io) io.emit('production:changed', { allocationDocumentId: ctx.params.id });
    return ctx.send({ data: updated });
  },

  // POST /pos/orders
  async createOrder(ctx: any) {
    if (!requireCashierPermission(ctx, 'orders.create')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { tableDocumentId: rawTableDocumentId, bookingDocumentId: rawBookingDocumentId, covers, notes, serviceMode: rawServiceMode, clientRequestId, daySessionId: requestedDaySessionId, openedAt: requestedOpenedAt, slotKey, slotStartAt, slotEndAt, slotLabel, staffId, staffName } = ctx.request.body ?? {};
    // Offline counter orders historically queued an empty string for the table
    // relation. Strapi treats it as a relation target and rejects the whole
    // order with "Invalid relations". Normalize both optional relations here
    // so already-persisted queues can recover after this deployment.
    const tableDocumentId = String(rawTableDocumentId ?? '').trim() || null;
    const bookingDocumentId = String(rawBookingDocumentId ?? '').trim() || null;
    const configuredStaff = ctx.state.posDevice?.staffRequired
      ? (Array.isArray(ctx.state.posDevice.staffAccess) ? ctx.state.posDevice.staffAccess : []).find((entry: any) => entry.enabled !== false && String(entry.id) === String(staffId ?? ''))
      : null;
    if (ctx.state.posDevice?.staffRequired && !configuredStaff) return ctx.badRequest('Enter a valid staff code before creating an order.');
    const terminal = terminalIdentity(ctx);
    const serviceMode = rawServiceMode ?? (tableDocumentId ? 'table' : 'counter');
    if (!['table', 'counter', 'takeaway'].includes(serviceMode)) {
      return ctx.badRequest('Invalid serviceMode');
    }
    if (serviceMode === 'table' && !tableDocumentId) {
      return ctx.badRequest('tableDocumentId is required for table orders');
    }
    if (ctx.state.posDevice?.posType === 'slot_driven') {
      if (!slotKey || !slotStartAt || !slotEndAt) return ctx.badRequest('Choose an available time slot before opening an order.');
      const orderCreatedAt = requestedOpenedAt && Number.isFinite(new Date(requestedOpenedAt).getTime()) ? new Date(requestedOpenedAt).getTime() : Date.now();
      const slotEndTime = new Date(slotEndAt).getTime();
      if (!Number.isFinite(slotEndTime) || slotEndTime <= orderCreatedAt) return ctx.conflict('This time slot has passed and is read-only. Choose the current or a future slot.');
      const settings = ctx.state.posDevice.slotSettings ?? {};
      const capacity = Math.max(1, Number(settings.capacityOverrides?.[String(slotKey)] ?? settings.defaultCapacity ?? 10));
      if (settings.capacityMode !== 'weighted_items') {
        const existingOrders = await strapi.documents('api::pos-order.pos-order').findMany({
          filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, terminalId: { $eq: ctx.state.posDevice.documentId }, slotKey: { $eq: String(slotKey) }, status: { $notIn: ['voided'] } },
          fields: ['documentId'], pagination: { pageSize: capacity + 1 },
        });
        if (existingOrders.length >= capacity && settings.allowOverbooking !== true) return ctx.conflict('This time slot is full. Choose another slot.');
      }
    }

    if (clientRequestId) {
      const existing = await strapi.documents('api::pos-order.pos-order').findFirst({
        filters: {
          clientRequestId: { $eq: String(clientRequestId) },
          restaurant: { documentId: { $eq: restaurant.documentId } },
        },
      });
      if (existing) return ctx.send({ data: existing });
    }

    let daySession = requestedDaySessionId
      ? await strapi.documents('api::pos-day-session.pos-day-session').findOne({ documentId: String(requestedDaySessionId), populate: { restaurant: { fields: ['documentId'] } } })
      : await latestDaySession(strapi, restaurant.documentId);
    if (!daySession || daySession.restaurant?.documentId && daySession.restaurant.documentId !== restaurant.documentId) {
      return ctx.conflict('Start the POS day before creating orders.');
    }
    const openedAt = requestedOpenedAt && Number.isFinite(new Date(requestedOpenedAt).getTime()) ? new Date(requestedOpenedAt).toISOString() : new Date().toISOString();
    if (daySession.status !== 'open') {
      const wasCreatedBeforeClose = requestedDaySessionId && daySession.closedAt && new Date(openedAt).getTime() <= new Date(daySession.closedAt).getTime();
      if (!wasCreatedBeforeClose) return ctx.conflict('The POS day is closed. Start a new day before creating orders.');
    }

    // Validate table belongs to this restaurant
    if (tableDocumentId) {
      const tables = await strapi.documents('api::table.table').findMany({
        filters: {
          documentId: { $eq: tableDocumentId },
          area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        },
        fields: ['documentId'],
        pagination: { pageSize: 1 },
      });
      if (!tables?.length) {
        return ctx.badRequest('Table not found or does not belong to your restaurant');
      }
    }

    // Validate booking if provided
    if (bookingDocumentId) {
      const bookings = await strapi.documents('api::booking.booking').findMany({
        filters: {
          documentId: { $eq: bookingDocumentId },
          restaurant: { documentId: { $eq: restaurant.documentId } },
        },
        fields: ['documentId'],
        pagination: { pageSize: 1 },
      });
      if (!bookings?.length) {
        return ctx.badRequest('Booking not found or does not belong to your restaurant');
      }
    }

    const bookosId = `pord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const order = await strapi.documents('api::pos-order.pos-order').create({
      data: {
        bookosId,
        status: 'open',
        covers: ctx.state.posDevice?.trackCovers === false ? null : (covers ? Number(covers) : null),
        notes: notes ?? null,
        openedAt,
        // Drafts do not consume a customer-facing number. A number is assigned
        // atomically in the first submit/finalization path instead.
        orderNumber: null,
        orderNumberDate: null,
        orderLabel: null,
        daySessionId: daySession.documentId,
        serviceMode,
        terminalId: terminal.id,
        terminalName: terminal.name,
        staffId: configuredStaff ? String(configuredStaff.id) : (staffId ? String(staffId) : null),
        staffName: configuredStaff ? String(configuredStaff.name) : (staffName ? String(staffName) : null),
        slotKey: slotKey ? String(slotKey) : null,
        slotStartAt: slotStartAt || null,
        slotEndAt: slotEndAt || null,
        slotLabel: slotLabel ? String(slotLabel) : null,
        restaurant: restaurant.documentId,
        table: tableDocumentId,
        booking: bookingDocumentId,
        clientRequestId: clientRequestId ? String(clientRequestId) : null,
      },
    });

    if (daySession.status === 'closed') {
      const sessionOrders = await strapi.documents('api::pos-order.pos-order').findMany({ filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, daySessionId: { $eq: daySession.documentId } }, populate: { orderItems: true, payments: true }, pagination: { pageSize: 10000 } });
      await strapi.documents('api::pos-day-session.pos-day-session').update({ documentId: daySession.documentId, data: { salesSummary: buildEndOfDayReport(sessionOrders ?? [], daySession.date) } as any });
    }

    writeAuditLog(strapi, restaurant.documentId, 'ORDER_CREATED', 'pos-order', order.documentId, null, { status: 'open' }, terminal.id ?? undefined);

    ctx.status = 201;
    return ctx.send({ data: order });
  },

  // GET /pos/orders/:id
  async getOrder(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const order: any = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: {
        orderItems: { populate: { menuItem: true, variant: true } },
        payments: true,
        table: true,
        booking: { fields: ['documentId', 'date', 'time', 'people'] },
        restaurant: { fields: ['documentId'] },
      },
    });

    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    return ctx.send({ data: order });
  },

  // GET /pos/orders/:id/timeline
  // Audit timestamps are deliberately returned as stable camera anchors. A future
  // camera integration can attach replayUrl/cameraTimestamp without changing the UI.
  async getOrderTimeline(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const order = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] }, payments: true, orderItems: true },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const entityIds = [order.documentId, ...(order.payments ?? []).map((p: any) => p.documentId), ...(order.orderItems ?? []).map((i: any) => i.documentId)];
    let events: any[] = [];
    try {
      events = await strapi.documents('api::pos-audit-log.pos-audit-log').findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, entityId: { $in: entityIds } },
        sort: ['occurredAt:asc'], pagination: { pageSize: 100 },
      });
    } catch (error: any) {
      strapi.log.warn(`POS timeline audit lookup failed for ${ctx.params.id}: ${error?.message}`);
    }
    return ctx.send({ data: events });
  },

  // PATCH /pos/orders/:id/status
  async updateOrderStatus(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { status: newStatus } = ctx.request.body ?? {};
    if (!newStatus) return ctx.badRequest('status is required');

    const order = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const allowed = VALID_TRANSITIONS[order.status] ?? [];
    if (!allowed.includes(newStatus)) {
      return ctx.badRequest(`Cannot transition from '${order.status}' to '${newStatus}'`);
    }

    const before = { status: order.status };
    const updateData: any = { status: newStatus };
    if (newStatus === 'paid' || newStatus === 'voided' || newStatus === 'closed') {
      updateData.closedAt = new Date().toISOString();
    }

    const updated = await strapi.documents('api::pos-order.pos-order').update({
      documentId: ctx.params.id,
      data: updateData,
    });

    writeAuditLog(strapi, restaurant.documentId, 'ORDER_STATUS_CHANGED', 'pos-order', ctx.params.id, before, { status: newStatus }, terminalIdentity(ctx).id ?? undefined);

    return ctx.send({ data: updated });
  },

  // POST /pos/orders/:id/send-to-kitchen
  async sendToKitchen(ctx: any) {
    if (!requireCashierPermission(ctx, 'orders.send_kitchen')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const order: any = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: {
        orderItems: { populate: { menuItem: { fields: ['documentId', 'name'], populate: { category: { fields: ['documentId', 'name'] } } }, variant: { fields: ['documentId', 'name'] } } },
        restaurant: { fields: ['documentId'] },
      },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    if (ctx.request.body?.confirmKitchenPrinted === true) {
      if (!order.kitchenTicketSnapshot) return ctx.badRequest('Kitchen ticket has not been prepared');
      const confirmedAt = new Date().toISOString();
      await strapi.documents('api::pos-order.pos-order').update({
        documentId: ctx.params.id,
        data: { kitchenPrintedAt: confirmedAt, kitchenPrintConfirmedAt: confirmedAt, kitchenPrintProtocolVersion: 3 } as any,
      });
      return ctx.send({ data: { confirmed: true, kitchenPrintedAt: confirmedAt } });
    }
    if (!['open', 'sent', 'partially_paid', 'paid'].includes(order.status)) {
      return ctx.badRequest('Order cannot send to kitchen in its current status');
    }

    const pendingItems = (order.orderItems ?? []).filter((i: any) => i.status === 'pending');
    const issueKitchenTicket = ctx.request.body?.issueKitchenTicket === true;
    const kitchenPrintIsConfirmed = !!order.kitchenPrintConfirmedAt && Number(order.kitchenPrintProtocolVersion) >= 3;

    const now = new Date().toISOString();
    const orderSession = order.daySessionId
      ? await strapi.documents('api::pos-day-session.pos-day-session').findOne({ documentId: order.daySessionId })
      : await latestDaySession(strapi, restaurant.documentId);
    const actionTerminal = terminalIdentity(ctx);
    const sequence = order.orderNumber || !orderSession
      ? { orderNumber: order.orderNumber ?? null, orderNumberDate: order.orderNumberDate ?? null, orderLabel: order.orderLabel ?? null }
      : await nextOrderNumber(strapi, restaurant, orderSession, { id: order.terminalId ?? actionTerminal.id, prefix: actionTerminal.prefix });
    // Sequential writes — SQLite pool=1
    for (const item of pendingItems) {
      await strapi.documents('api::pos-order-item.pos-order-item').update({
        documentId: item.documentId,
        data: { status: 'sent', sentToKitchenAt: now },
      });
    }

    const kitchenTicket = order.kitchenTicketSnapshot ?? {
      ...order,
      ...sequence,
      orderItems: (order.orderItems ?? []).filter((item: any) => item.status !== 'voided'),
      payments: [],
    };
    const shouldPrint = issueKitchenTicket && !kitchenPrintIsConfirmed;
    if (order.status === 'open' || shouldPrint || !order.kitchenTicketSnapshot) {
      await strapi.documents('api::pos-order.pos-order').update({
        documentId: ctx.params.id,
        data: {
          ...(order.status === 'open' ? { status: 'sent' } : {}),
          ...(!order.orderNumber ? sequence : {}),
          ...(!order.terminalId && actionTerminal.id ? { terminalId: actionTerminal.id, terminalName: actionTerminal.name } : {}),
          ...(!order.kitchenTicketSnapshot ? { kitchenTicketSnapshot: kitchenTicket } : {}),
        },
      });
    }

    writeAuditLog(strapi, restaurant.documentId, 'SENT_TO_KITCHEN', 'pos-order', ctx.params.id, null, { sentCount: pendingItems.length }, terminalIdentity(ctx).id ?? undefined);

    return ctx.send({ data: { sentCount: pendingItems.length, shouldPrint, kitchenTicket } });
  },

  // POST /pos/orders/:id/checkout
  async checkout(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const order = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: {
        orderItems: true,
        payments: true,
        restaurant: { fields: ['documentId'] },
      },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const totals = computeOrderTotals(order);
    return ctx.send({ data: { ...totals, currency: 'EUR' } });
  },

  // POST /pos/orders/:id/void
  async voidOrder(ctx: any) {
    if (!requireCashierPermission(ctx, 'orders.void')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const order = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: ctx.params.id,
      populate: {
        orderItems: true,
        restaurant: { fields: ['documentId'] },
      },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    if (['paid', 'voided'].includes(order.status)) {
      return ctx.badRequest(`Cannot void an order with status '${order.status}'`);
    }

    const splitGroupId = (order as any).splitGroupId;
    const splitMembers = splitGroupId
      ? await strapi.documents('api::pos-order.pos-order').findMany({
        filters: { splitGroupId: { $eq: splitGroupId } } as any,
        populate: { orderItems: true },
        pagination: { pageSize: 100 },
      })
      : [order];
    const before = { status: order.status, itemCount: (order.orderItems ?? []).length, splitParts: splitMembers.length };
    const now = new Date().toISOString();

    // Sequential writes — SQLite pool=1. A split ticket is one customer order:
    // voiding any part must release every part and its capacity together.
    for (const member of splitMembers) {
      for (const item of member.orderItems ?? []) {
        if (item.status !== 'voided') {
          await strapi.documents('api::pos-order-item.pos-order-item').update({
            documentId: item.documentId,
            data: { status: 'voided' },
          });
        }
      }
      await strapi.documents('api::pos-order.pos-order').update({
        documentId: member.documentId,
        data: { status: 'voided', closedAt: now },
      });
    }

    writeAuditLog(strapi, restaurant.documentId, 'ORDER_VOIDED', 'pos-order', ctx.params.id, before, { status: 'voided' }, terminalIdentity(ctx).id ?? undefined);

    return ctx.send({ data: splitMembers.find((member: any) => member.documentId === ctx.params.id) ?? order, splitPartsVoided: splitMembers.length });
  },

  // POST /pos/payments
  async processPayment(ctx: any) {
    if (!requireCashierPermission(ctx, 'orders.pay')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { orderDocumentId, amount, tenderType, tipAmount, gatewayRef, clientRequestId } = ctx.request.body ?? {};
    if (!orderDocumentId) return ctx.badRequest('orderDocumentId is required');
    if (amount === undefined || amount === null) return ctx.badRequest('amount is required');
    if (!tenderType) return ctx.badRequest('tenderType is required');
    const parsedAmount = Number(amount);
    const parsedTip = tipAmount == null ? 0 : Number(tipAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return ctx.badRequest('amount must be a positive number');
    if (!Number.isFinite(parsedTip) || parsedTip < 0) return ctx.badRequest('tipAmount must be a non-negative number');

    // PCI guard — reject raw PAN
    if (gatewayRef && PAN_PATTERN.test(String(gatewayRef).trim())) {
      return ctx.badRequest('gatewayRef must not be a raw card number');
    }

    const order: any = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: orderDocumentId,
      populate: {
        orderItems: true,
        payments: true,
        restaurant: { fields: ['documentId'] },
      },
    });
    if (!order) return ctx.notFound('Order not found');
    if (order.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    if (['paid', 'voided'].includes(order.status)) {
      if (clientRequestId) {
        const existing = await strapi.documents('api::pos-payment.pos-payment').findFirst({
          filters: {
            clientRequestId: { $eq: String(clientRequestId) },
            restaurant: { documentId: { $eq: restaurant.documentId } },
          },
        });
        if (existing) return ctx.send({ data: { payment: existing, orderStatus: order.status, totals: computeOrderTotals(order) } });
      }
      return ctx.badRequest(`Cannot add payment to an order with status '${order.status}'`);
    }

    const unweighedItems = (order.orderItems ?? []).filter(
      (item: any) => item.status !== 'voided' && item.weightGrams != null && item.weightIsEstimate === true,
    );
    if (unweighedItems.length > 0) {
      return ctx.badRequest('Confirm the actual scale weight for every weighed item before taking payment.');
    }

    if (clientRequestId) {
      const existing = await strapi.documents('api::pos-payment.pos-payment').findFirst({
        filters: {
          clientRequestId: { $eq: String(clientRequestId) },
          restaurant: { documentId: { $eq: restaurant.documentId } },
        },
      });
      if (existing) return ctx.send({ data: { payment: existing, orderStatus: order.status, totals: computeOrderTotals(order) } });
    }

    const bookosId = `ppay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const terminal = terminalIdentity(ctx);
    const payment = await strapi.documents('api::pos-payment.pos-payment').create({
      data: {
        bookosId,
        amount: parsedAmount,
        tenderType,
        gatewayRef: gatewayRef ?? null,
        tipAmount: parsedTip,
        clientRequestId: clientRequestId ? String(clientRequestId) : null,
        status: 'completed',
        processedAt: new Date().toISOString(),
        terminalId: terminal.id ?? order.terminalId ?? null,
        order: orderDocumentId,
        restaurant: restaurant.documentId,
      },
    });

    // Recompute balance server-side with fresh data
    const refreshedOrder = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: orderDocumentId,
      populate: { orderItems: true, payments: true },
    });
    const totals = computeOrderTotals(refreshedOrder);

    const newOrderStatus = totals.balance <= 0 ? 'paid' : 'partially_paid';
    const updateData: any = { status: newOrderStatus };
    if (!order.orderNumber) {
      const orderSession = order.daySessionId
        ? await strapi.documents('api::pos-day-session.pos-day-session').findOne({ documentId: order.daySessionId })
        : await latestDaySession(strapi, restaurant.documentId);
      if (orderSession) {
        Object.assign(updateData, await nextOrderNumber(strapi, restaurant, orderSession, { id: order.terminalId ?? terminal.id, prefix: terminal.prefix }));
      }
    }
    if (newOrderStatus === 'paid') updateData.closedAt = new Date().toISOString();

    const numberedOrder: any = await strapi.documents('api::pos-order.pos-order').update({
      documentId: orderDocumentId,
      data: updateData,
    });
    if (updateData.orderNumber != null) await applyOrderSequenceToSplitGroup(strapi, order, {
      orderNumber: updateData.orderNumber,
      orderNumberDate: updateData.orderNumberDate,
      orderLabel: updateData.orderLabel,
    });
    if (newOrderStatus === 'paid' && order.splitGroupId) {
      const splitMembers = await strapi.documents('api::pos-order.pos-order').findMany({ filters: { splitGroupId: { $eq: order.splitGroupId } } as any, fields: ['documentId'], pagination: { pageSize: 100 } });
      for (const member of splitMembers ?? []) if (member.documentId !== orderDocumentId) await strapi.documents('api::pos-order.pos-order').update({ documentId: member.documentId, data: { status: 'paid', closedAt: updateData.closedAt } as any });
    }

    if (order.daySessionId) {
      const session = await strapi.documents('api::pos-day-session.pos-day-session').findOne({ documentId: order.daySessionId });
      if (session?.status === 'closed') {
        const sessionOrders = await strapi.documents('api::pos-order.pos-order').findMany({ filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, daySessionId: { $eq: session.documentId } }, populate: { orderItems: true, payments: true }, pagination: { pageSize: 10000 } });
        await strapi.documents('api::pos-day-session.pos-day-session').update({ documentId: session.documentId, data: { salesSummary: buildEndOfDayReport(sessionOrders ?? [], session.date) } as any });
      }
    }

    writeAuditLog(strapi, restaurant.documentId, 'PAYMENT_PROCESSED', 'pos-payment', payment.documentId, null, { amount, tenderType, orderStatus: newOrderStatus }, terminal.id ?? order.terminalId);

    ctx.status = 201;
    return ctx.send({ data: { payment, orderStatus: newOrderStatus, totals, orderNumber: numberedOrder?.orderNumber ?? null, orderNumberDate: numberedOrder?.orderNumberDate ?? null, orderLabel: numberedOrder?.orderLabel ?? null } });
  },

  // POST /pos/payments/:id/refund
  async refundPayment(ctx: any) {
    if (!requireCashierPermission(ctx, 'payments.refund')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const payment = await strapi.documents('api::pos-payment.pos-payment').findOne({
      documentId: ctx.params.id,
      populate: {
        order: {
          populate: { orderItems: true, payments: true },
        },
        restaurant: { fields: ['documentId'] },
      },
    });
    if (!payment) return ctx.notFound('Payment not found');
    if (payment.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    if (payment.status !== 'completed') {
      return ctx.badRequest(`Cannot refund a payment with status '${payment.status}'`);
    }

    const before = { status: payment.status, amount: payment.amount };
    const updated = await strapi.documents('api::pos-payment.pos-payment').update({
      documentId: ctx.params.id,
      data: { status: 'refunded' },
    });

    // Recompute order status after refund
    if (payment.order) {
      const refreshedOrder = await strapi.documents('api::pos-order.pos-order').findOne({
        documentId: payment.order.documentId,
        populate: { orderItems: true, payments: true },
      });
      const totals = computeOrderTotals(refreshedOrder);
      let newStatus = refreshedOrder.status;
      if (totals.balance > 0 && newStatus === 'paid') {
        newStatus = totals.totalPaid > 0 ? 'partially_paid' : 'sent';
        await strapi.documents('api::pos-order.pos-order').update({
          documentId: payment.order.documentId,
          data: { status: newStatus, closedAt: null },
        });
      }
    }

    writeAuditLog(strapi, restaurant.documentId, 'PAYMENT_REFUNDED', 'pos-payment', ctx.params.id, before, { status: 'refunded' }, terminalIdentity(ctx).id ?? undefined);

    return ctx.send({ data: updated });
  },

  // POST /pos/cash-sessions/open
  async openCashSession(ctx: any) {
    if (!requireCashierPermission(ctx, 'drawer.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const terminal = terminalIdentity(ctx);

    // Check for existing open session
    const existing = await strapi.documents('api::cash-session.cash-session').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        closedAt: { $null: true },
        ...(terminal.id ? { terminalId: { $eq: terminal.id } } : {}),
      },
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
    if (existing?.length) {
      return ctx.badRequest('A cash session is already open. Close it before opening a new one.');
    }

    const { openingFloat } = ctx.request.body ?? {};
    if (openingFloat === undefined || openingFloat === null) {
      return ctx.badRequest('openingFloat is required');
    }

    const bookosId = `csess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const session = await strapi.documents('api::cash-session.cash-session').create({
      data: {
        bookosId,
        terminalId: terminal.id,
        terminalName: terminal.name,
        openingFloat: parseFloat(String(openingFloat)),
        openedAt: new Date().toISOString(),
        restaurant: restaurant.documentId,
      },
    });

    writeAuditLog(strapi, restaurant.documentId, 'CASH_SESSION_OPENED', 'cash-session', session.documentId, null, { openingFloat }, terminal.id ?? undefined);

    ctx.status = 201;
    return ctx.send({ data: session });
  },

  // POST /pos/cash-sessions/close
  async closeCashSession(ctx: any) {
    if (!requireCashierPermission(ctx, 'drawer.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const terminal = terminalIdentity(ctx);

    const sessions = await strapi.documents('api::cash-session.cash-session').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        closedAt: { $null: true },
        ...(terminal.id ? { terminalId: { $eq: terminal.id } } : {}),
      },
      pagination: { pageSize: 1 },
    });
    const session = sessions?.[0];
    if (!session) return ctx.notFound('No open cash session found');

    const { closingCash } = ctx.request.body ?? {};
    if (closingCash === undefined || closingCash === null) {
      return ctx.badRequest('closingCash is required');
    }

    // Sum all completed cash payments since session opened
    const cashPayments = await strapi.documents('api::pos-payment.pos-payment').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        tenderType: { $eq: 'cash' },
        status: { $eq: 'completed' },
        processedAt: { $gte: session.openedAt },
        ...(session.terminalId ? { terminalId: { $eq: session.terminalId } } : {}),
      },
      fields: ['amount'],
      pagination: { pageSize: 10000 },
    });
    let expectedCash = parseFloat(String(session.openingFloat ?? '0'));
    for (const p of cashPayments ?? []) {
      expectedCash += parseFloat(String(p.amount ?? '0'));
    }
    const cashExpenses = await strapi.documents(POS_EXPENSE_UID).findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        paidFrom: { $eq: 'cash' },
        occurredAt: { $gte: session.openedAt },
        ...(session.terminalId ? { terminalId: { $eq: session.terminalId } } : {}),
      },
      fields: ['amount'], pagination: { pageSize: 10000 },
    });
    for (const expense of cashExpenses ?? []) expectedCash -= parseFloat(String(expense.amount ?? '0'));

    const closing = parseFloat(String(closingCash));
    const variance = Math.round((closing - expectedCash) * 100) / 100;
    const now = new Date().toISOString();

    const updated = await strapi.documents('api::cash-session.cash-session').update({
      documentId: session.documentId,
      data: {
        closingCash: closing,
        expectedCash: Math.round(expectedCash * 100) / 100,
        variance,
        closedAt: now,
      },
    });

    writeAuditLog(strapi, restaurant.documentId, 'CASH_SESSION_CLOSED', 'cash-session', session.documentId, { openingFloat: session.openingFloat }, { closingCash: closing, expectedCash, variance }, session.terminalId ?? undefined);

    return ctx.send({ data: updated });
  },

  // GET /pos/cash-sessions/current
  async currentCashSession(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const terminal = terminalIdentity(ctx);

    const sessions = await strapi.documents('api::cash-session.cash-session').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        closedAt: { $null: true },
        ...(terminal.id ? { terminalId: { $eq: terminal.id } } : {}),
      },
      pagination: { pageSize: 1 },
    });

    return ctx.send({ data: sessions?.[0] ?? null });
  },

  async cashDrawer(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const terminal = terminalIdentity(ctx);
    const sessions = await strapi.documents('api::cash-session.cash-session').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, closedAt: { $null: true }, ...(terminal.id ? { terminalId: { $eq: terminal.id } } : {}) },
      sort: ['openedAt:desc'], pagination: { pageSize: 1 },
    });
    const session = sessions?.[0] ?? null;
    if (!session) return ctx.send({ data: { session: null, openingCash: 0, cashSales: 0, cashExpenses: 0, expectedCash: 0, cardSales: 0 } });
    const sessionOpenedAt = session.openedAt ?? session.createdAt;
    const [payments, expenses] = await Promise.all([
      strapi.documents('api::pos-payment.pos-payment').findMany({ filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, status: { $eq: 'completed' }, processedAt: { $gte: sessionOpenedAt }, ...(session.terminalId ? { terminalId: { $eq: session.terminalId } } : {}) }, fields: ['amount', 'tenderType'], pagination: { pageSize: 10000 } }),
      strapi.documents(POS_EXPENSE_UID).findMany({ filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, occurredAt: { $gte: sessionOpenedAt }, ...(session.terminalId ? { terminalId: { $eq: session.terminalId } } : {}) }, pagination: { pageSize: 10000 } }),
    ]);
    const openingCash = toMoneyNumber(session.openingFloat);
    const cashSales = toMoneyNumber((payments ?? []).filter((p: any) => p.tenderType === 'cash').reduce((sum: number, p: any) => sum + Number(p.amount), 0));
    const cardSales = toMoneyNumber((payments ?? []).filter((p: any) => p.tenderType !== 'cash').reduce((sum: number, p: any) => sum + Number(p.amount), 0));
    const cashExpenses = toMoneyNumber((expenses ?? []).filter((e: any) => e.paidFrom === 'cash').reduce((sum: number, e: any) => sum + Number(e.amount), 0));
    return ctx.send({ data: { session, openingCash, cashSales, cardSales, cashExpenses, expectedCash: toMoneyNumber(openingCash + cashSales - cashExpenses) } });
  },

  async listExpenses(ctx: any) {
    if (!requireCashierPermission(ctx, 'expenses.view')) return;
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const terminal = terminalIdentity(ctx);
    const date = String(ctx.query.date ?? new Date().toISOString().slice(0, 10));
    const rows = await strapi.documents(POS_EXPENSE_UID).findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, occurredAt: { $gte: `${date}T00:00:00.000Z`, $lte: `${date}T23:59:59.999Z` }, ...(terminal.id ? { terminalId: { $eq: terminal.id } } : {}) },
      sort: ['occurredAt:desc'], pagination: { pageSize: 1000 },
    });
    return ctx.send({ data: rows });
  },

  async createExpense(ctx: any) {
    if (!requireCashierPermission(ctx, 'expenses.create')) return;
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const terminal = terminalIdentity(ctx);
    const { description, category, amount, paidFrom, occurredAt } = ctx.request.body ?? {};
    if (!String(description ?? '').trim()) return ctx.badRequest('Description is required');
    const numericAmount = strictExpenseAmount(amount);
    if (numericAmount === null) return ctx.badRequest('Amount must be a positive number with no more than two decimal places');
    const row = await strapi.documents(POS_EXPENSE_UID).create({ data: { description: String(description).trim(), category: String(category ?? '').trim().slice(0, 60) || null, amount: numericAmount, paidFrom: ['cash', 'card', 'other'].includes(paidFrom) ? paidFrom : 'cash', occurredAt: occurredAt ?? new Date().toISOString(), terminalId: terminal.id, terminalName: terminal.name, restaurant: restaurant.documentId } });
    writeAuditLog(strapi, restaurant.documentId, 'EXPENSE_CREATED', 'pos-expense', row.documentId, null, { description, amount: numericAmount, paidFrom, createdAt: row.createdAt }, terminal.id ?? undefined);
    return ctx.send({ data: row });
  },

  async updateExpense(ctx: any) {
    if (!requireCashierPermission(ctx, 'expenses.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const row = await strapi.documents(POS_EXPENSE_UID).findOne({ documentId: ctx.params.id, populate: { restaurant: { fields: ['documentId'] } } });
    if (!row) return ctx.notFound('Expense not found'); if (row.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    const body = ctx.request.body ?? {}; const numericAmount = body.amount == null ? null : strictExpenseAmount(body.amount); if (body.amount != null && numericAmount === null) return ctx.badRequest('Amount must be a positive number with no more than two decimal places');
    const updated = await strapi.documents(POS_EXPENSE_UID).update({ documentId: ctx.params.id, data: { ...(body.description != null ? { description: String(body.description).trim() } : {}), ...(body.category !== undefined ? { category: String(body.category ?? '').trim() || null } : {}), ...(numericAmount !== null ? { amount: numericAmount } : {}), ...(body.paidFrom && ['cash', 'card', 'other'].includes(body.paidFrom) ? { paidFrom: body.paidFrom } : {}), ...(body.occurredAt ? { occurredAt: body.occurredAt } : {}) } as any });
    writeAuditLog(strapi, restaurant.documentId, 'EXPENSE_UPDATED', 'pos-expense', row.documentId, row, updated); return ctx.send({ data: updated });
  },

  async deleteExpense(ctx: any) {
    if (!requireCashierPermission(ctx, 'expenses.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const row = await strapi.documents(POS_EXPENSE_UID).findOne({ documentId: ctx.params.id, populate: { restaurant: { fields: ['documentId'] } } });
    if (!row) return ctx.notFound('Expense not found'); if (row.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();
    await strapi.documents(POS_EXPENSE_UID).delete({ documentId: ctx.params.id });
    writeAuditLog(strapi, restaurant.documentId, 'EXPENSE_DELETED', 'pos-expense', row.documentId, row, null); return ctx.send({ data: { documentId: row.documentId } });
  },

  async getImouConfig(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const config: any = await (strapi.documents('api::restaurant.restaurant') as any).findOne({ documentId: restaurant.documentId, fields: ['imouAppId', 'imouAppSecret', 'imouDataCenter', 'imouCameraDeviceId', 'imouCameraChannelId', 'imouCameraName'] });
    return ctx.send({ data: { appId: config?.imouAppId ?? '', hasSecret: !!config?.imouAppSecret, dataCenter: config?.imouDataCenter ?? '', camera: config?.imouCameraDeviceId ? { deviceId: config.imouCameraDeviceId, channelId: config.imouCameraChannelId ?? '0', name: config.imouCameraName ?? config.imouCameraDeviceId } : null } });
  },

  async saveImouConfig(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const { appId, appSecret, dataCenter } = ctx.request.body ?? {};
    if (!String(appId ?? '').trim() || !String(dataCenter ?? '').trim()) return ctx.badRequest('App ID and data center are required');
    try { imouHost(dataCenter); } catch (error: any) { return ctx.badRequest(error.message); }
    const current: any = await (strapi.documents('api::restaurant.restaurant') as any).findOne({ documentId: restaurant.documentId, fields: ['imouAppSecret'] });
    if (!String(appSecret ?? '').trim() && !current?.imouAppSecret) return ctx.badRequest('App Secret is required');
    await strapi.documents('api::restaurant.restaurant').update({ documentId: restaurant.documentId, data: { imouAppId: String(appId).trim(), ...(String(appSecret ?? '').trim() ? { imouAppSecret: String(appSecret).trim() } : {}), imouDataCenter: String(dataCenter).trim().toLowerCase() } as any });
    return ctx.send({ data: { saved: true } });
  },

  async listImouCameras(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    try {
      const config = await imouConfig(strapi, restaurant.documentId); const token = await imouToken(config);
      const data: any = await imouCall(config, 'v2/device.detail.page', { token, page: 1, pageSize: 50, source: 'bindAndShare' });
      const devices = data?.deviceList ?? data?.devices ?? [];
      const cameras = devices.flatMap((device: any) => (device.channelList?.length ? device.channelList : [{ channelId: '0', channelName: device.name }]).map((channel: any) => ({ deviceId: device.deviceId, channelId: String(channel.channelId ?? '0'), name: channel.channelName || device.name || device.deviceId, online: channel.channelOnline ?? device.deviceOnline ?? device.online ?? false })));
      return ctx.send({ data: cameras });
    } catch (error: any) { return ctx.badRequest(error.message); }
  },

  async selectImouCamera(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    const { deviceId, channelId, name } = ctx.request.body ?? {}; if (!deviceId) return ctx.badRequest('deviceId is required');
    await strapi.documents('api::restaurant.restaurant').update({ documentId: restaurant.documentId, data: { imouCameraDeviceId: String(deviceId), imouCameraChannelId: String(channelId ?? '0'), imouCameraName: String(name ?? deviceId) } as any });
    return ctx.send({ data: { saved: true } });
  },

  async imouPreview(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    try { const config = await imouConfig(strapi, restaurant.documentId); if (!config.imouCameraDeviceId) return ctx.badRequest('Select a camera first'); const token = await imouToken(config); const data: any = await imouCall(config, 'bindDeviceLive', { token, deviceId: config.imouCameraDeviceId, channelId: config.imouCameraChannelId ?? '0', streamId: 1 }); const stream = (data?.streams ?? []).find((entry: any) => Number(entry.streamId) === 1) ?? data?.streams?.[0]; return ctx.send({ data: { hls: stream?.hls, coverUrl: stream?.coverUrl } }); } catch (error: any) { return ctx.badRequest(error.message); }
  },

  async imouPlayback(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi); if (!restaurant) return;
    try {
      const config = await imouConfig(strapi, restaurant.documentId); if (!config.imouCameraDeviceId) return ctx.badRequest('Select a camera first');
      const at = new Date(ctx.request.body?.timestamp); if (!Number.isFinite(at.getTime())) return ctx.badRequest('Valid timestamp is required');
      const start = new Date(at.getTime() - 30_000); const end = new Date(at.getTime() + 30_000);
      const formatter = new Intl.DateTimeFormat('sv-SE', {
        timeZone: restaurant.timezoneId || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      });
      const fmt = (date: Date) => formatter.format(date);
      const token = await imouToken(config);
      const data: any = await imouCall(config, 'createDeviceRecordHls', { token, deviceId: config.imouCameraDeviceId, channelId: config.imouCameraChannelId ?? '0', streamId: 1, beginTime: fmt(start), endTime: fmt(end), recordType: ctx.request.body?.recordType === 'cloudRecord' ? 'cloudRecord' : 'localRecord' });
      return ctx.send({ data: { url: data?.url, beginTime: start.toISOString(), endTime: end.toISOString() } });
    } catch (error: any) { return ctx.badRequest(error.message); }
  },

  // PATCH /pos/menu-items/:id/availability
  async setItemAvailability(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const item = await strapi.documents('api::menu-item.menu-item').findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    });
    if (!item) return ctx.notFound('Menu item not found');
    if (item.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const { isAvailable } = ctx.request.body ?? {};
    if (typeof isAvailable !== 'boolean') {
      return ctx.badRequest('isAvailable must be a boolean');
    }

    const before = { isAvailable: item.isAvailable };
    await strapi.documents('api::menu-item.menu-item').update({
      documentId: ctx.params.id,
      data: { isAvailable },
    });

    writeAuditLog(strapi, restaurant.documentId, 'ITEM_AVAILABILITY_CHANGED', 'menu-item', ctx.params.id, before, { isAvailable });

    const updated = await strapi.documents('api::menu-item.menu-item').findOne({
      documentId: ctx.params.id,
      populate: { category: true, variants: true, modifiers: true, dietaryTags: true },
    });

    return ctx.send({ data: updated });
  },

  // GET /pos/dietary-tags
  async listDietaryTags(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const tags = await strapi.documents(DIETARY_TAG_UID).findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      sort: ['sortOrder:asc', 'name:asc'],
      pagination: { pageSize: 100 },
    });

    return ctx.send({ data: tags });
  },

  // POST /pos/dietary-tags
  async createDietaryTag(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const name = String(body.name ?? '').trim();
    if (!name) return ctx.badRequest('name is required');

    const tag = await strapi.documents(DIETARY_TAG_UID).create({
      data: {
        bookosId: String(body.bookosId ?? `diet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
        name,
        icon: String(body.icon ?? 'AlertTriangle').trim() || 'AlertTriangle',
        color: String(body.color ?? '#B7791F').trim() || '#B7791F',
        sortOrder: Number(body.sortOrder ?? 0) || 0,
        restaurant: restaurant.documentId,
      },
    });

    return ctx.created({ data: tag });
  },

  // PUT /pos/dietary-tags/:id
  async updateDietaryTag(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const tag = await strapi.documents(DIETARY_TAG_UID).findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    }) as any;
    if (!tag) return ctx.notFound('Dietary tag not found');
    if (tag.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const data: any = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.icon !== undefined) data.icon = String(body.icon).trim() || 'AlertTriangle';
    if (body.color !== undefined) data.color = String(body.color).trim() || '#B7791F';
    if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder) || 0;
    if (data.name === '') return ctx.badRequest('name is required');

    const updated = await strapi.documents(DIETARY_TAG_UID).update({
      documentId: ctx.params.id,
      data,
    });

    return ctx.send({ data: updated });
  },

  // DELETE /pos/dietary-tags/:id
  async deleteDietaryTag(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const tag = await strapi.documents(DIETARY_TAG_UID).findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    }) as any;
    if (!tag) return ctx.notFound('Dietary tag not found');
    if (tag.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    await strapi.documents(DIETARY_TAG_UID).delete({ documentId: ctx.params.id });
    return ctx.send({ data: { documentId: ctx.params.id } });
  },

  // GET /pos/coupons
  async listCoupons(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const coupons = await strapi.documents(COUPON_UID).findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      populate: { menuCategories: true, menuItems: { populate: { category: true } } },
      sort: ['active:desc', 'createdAt:desc'],
      pagination: { pageSize: 200 },
    });

    return ctx.send({ data: coupons });
  },

  // POST /pos/coupons
  async createCoupon(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const { menuCategoryDocumentIds, menuItemDocumentIds, ...data } = couponPayload(body);
    if (!data.code) return ctx.badRequest('code is required');
    if (data.discountType !== 'free_delivery' && data.discountValue <= 0) {
      return ctx.badRequest('discountValue must be greater than 0');
    }
    const targets = await assertCouponTargets(
      strapi,
      restaurant.documentId,
      data.appliesToMenu,
      menuCategoryDocumentIds,
      menuItemDocumentIds,
    );
    if (targets.error) return ctx.badRequest(targets.error);

    const existing = await strapi.documents(COUPON_UID).findMany({
      filters: {
        code: { $eq: data.code },
        restaurant: { documentId: { $eq: restaurant.documentId } },
      },
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
    if (existing?.length) return ctx.badRequest('A coupon with this code already exists');

    const coupon = await strapi.documents(COUPON_UID).create({
      data: {
        ...data,
        bookosId: String(body.bookosId ?? `coup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
        restaurant: restaurant.documentId,
        menuCategories: targets.menuCategories,
        menuItems: targets.menuItems,
      },
      populate: { menuCategories: true, menuItems: true },
    });

    return ctx.created({ data: coupon });
  },

  // PUT /pos/coupons/:id
  async updateCoupon(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const coupon = await strapi.documents(COUPON_UID).findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] }, menuCategories: true, menuItems: true },
    }) as any;
    if (!coupon) return ctx.notFound('Coupon not found');
    if (coupon.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const { menuCategoryDocumentIds, menuItemDocumentIds, ...data } = couponPayload({
      ...coupon,
      ...body,
      menuCategoryDocumentIds: body.menuCategoryDocumentIds ?? (coupon.menuCategories ?? []).map((entry: any) => entry.documentId),
      menuItemDocumentIds: body.menuItemDocumentIds ?? (coupon.menuItems ?? []).map((entry: any) => entry.documentId),
    });
    if (!data.code) return ctx.badRequest('code is required');
    if (data.discountType !== 'free_delivery' && data.discountValue <= 0) {
      return ctx.badRequest('discountValue must be greater than 0');
    }
    const targets = await assertCouponTargets(
      strapi,
      restaurant.documentId,
      data.appliesToMenu,
      menuCategoryDocumentIds,
      menuItemDocumentIds,
    );
    if (targets.error) return ctx.badRequest(targets.error);

    if (data.code !== coupon.code) {
      const existing = await strapi.documents(COUPON_UID).findMany({
        filters: {
          code: { $eq: data.code },
          restaurant: { documentId: { $eq: restaurant.documentId } },
        },
        fields: ['documentId'],
        pagination: { pageSize: 5 },
      });
      if (existing?.some((entry: any) => entry.documentId !== ctx.params.id)) {
        return ctx.badRequest('A coupon with this code already exists');
      }
    }

    const updated = await strapi.documents(COUPON_UID).update({
      documentId: ctx.params.id,
      data: {
        ...data,
        menuCategories: targets.menuCategories,
        menuItems: targets.menuItems,
      } as any,
      populate: { menuCategories: true, menuItems: true },
    });

    return ctx.send({ data: updated });
  },

  // DELETE /pos/coupons/:id
  async deleteCoupon(ctx: any) {
    const restaurant = await assertMenuAccess(ctx, strapi);
    if (!restaurant) return;

    const coupon = await strapi.documents(COUPON_UID).findOne({
      documentId: ctx.params.id,
      populate: { restaurant: { fields: ['documentId'] } },
    }) as any;
    if (!coupon) return ctx.notFound('Coupon not found');
    if (coupon.restaurant?.documentId !== restaurant.documentId) return ctx.forbidden();

    await strapi.documents(COUPON_UID).delete({ documentId: ctx.params.id });
    return ctx.send({ data: { documentId: ctx.params.id } });
  },

  // GET /pos/reports/end-of-day
  async endOfDayReport(ctx: any) {
    if (!requireCashierPermission(ctx, 'analytics.view')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { date } = ctx.query;
    if (!date) return ctx.badRequest('date query param is required (YYYY-MM-DD)');

    const start = `${date}T00:00:00.000Z`;
    const end = `${date}T23:59:59.999Z`;

    const orders = await strapi.documents('api::pos-order.pos-order').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        openedAt: { $gte: start, $lte: end },
        ...((ctx.state.posDevice?.documentId ?? ctx.query.terminalId) ? { terminalId: { $eq: String(ctx.state.posDevice?.documentId ?? ctx.query.terminalId) } } : {}),
      },
      populate: {
        orderItems: { populate: { menuItem: { fields: ['documentId', 'name'], populate: { category: { fields: ['documentId', 'name'] } } } } },
        payments: true,
      },
      pagination: { pageSize: 10000 },
    });

    return ctx.send({ data: buildEndOfDayReport(orders ?? [], date) });
  },

  // GET /pos/reports/shift
  async shiftReport(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { date } = ctx.query;
    if (!date) return ctx.badRequest('date query param is required (YYYY-MM-DD)');

    const start = `${date}T00:00:00.000Z`;
    const end = `${date}T23:59:59.999Z`;

    const orders = await strapi.documents('api::pos-order.pos-order').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        openedAt: { $gte: start, $lte: end },
      },
      populate: {
        orderItems: { populate: { menuItem: { fields: ['documentId', 'name'] } } },
        payments: true,
      },
      pagination: { pageSize: 10000 },
    });

    return ctx.send({ data: buildShiftReport(orders ?? [], date) });
  },

  // GET /pos/reports/item-sales
  async itemSalesReport(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { dateFrom, dateTo } = ctx.query;
    if (!dateFrom || !dateTo) return ctx.badRequest('dateFrom and dateTo query params are required (YYYY-MM-DD)');

    const start = `${dateFrom}T00:00:00.000Z`;
    const end = `${dateTo}T23:59:59.999Z`;

    const orders = await strapi.documents('api::pos-order.pos-order').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        status: { $in: ['paid', 'closed'] },
        openedAt: { $gte: start, $lte: end },
      },
      populate: {
        orderItems: { populate: { menuItem: { fields: ['documentId', 'name'] } } },
        payments: true,
      },
      pagination: { pageSize: 10000 },
    });

    return ctx.send({ data: buildItemSalesReport(orders ?? []) });
  },

  // ── Day Sessions ─────────────────────────────────────────────────────────

  // GET /pos/day-sessions/:date
  async getDaySession(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const session = await latestDaySession(strapi, restaurant.documentId);
    return ctx.send({ data: session ?? { date: ctx.params.date, status: 'not_started', openedAt: null, closedAt: null } });
  },

  async listDaySessions(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const sessions = await strapi.documents('api::pos-day-session.pos-day-session').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      sort: ['openedAt:desc', 'createdAt:desc'], pagination: { pageSize: 100 },
    } as any);
    return ctx.send({ data: sessions ?? [] });
  },

  async startDaySession(ctx: any) {
    if (!requireCashierPermission(ctx, 'day.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;
    const latest = await latestDaySession(strapi, restaurant.documentId);
    if (latest?.status === 'open') return ctx.badRequest('A POS day is already open.');
    const openedAt = new Date();
    const date = restaurantDate(openedAt, restaurant.timezoneId);
    const session = await strapi.documents('api::pos-day-session.pos-day-session').create({
      data: { date, status: 'open', openedAt: openedAt.toISOString(), closedAt: null, restaurant: restaurant.documentId },
    });
    writeAuditLog(strapi, restaurant.documentId, 'DAY_STARTED', 'pos-day-session', session.documentId, null, { date, openedAt: openedAt.toISOString() }, terminalIdentity(ctx).id ?? undefined);
    return ctx.send({ data: session });
  },

  // POST /pos/day-sessions/:date/close
  async closeDaySession(ctx: any) {
    if (!requireCashierPermission(ctx, 'day.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const session = await latestDaySession(strapi, restaurant.documentId);
    if (!session || session.status !== 'open') return ctx.badRequest('No open POS day found.');
    const now = new Date().toISOString();
    const updated = await strapi.documents('api::pos-day-session.pos-day-session').update({ documentId: session.documentId, data: { status: 'closed', closedAt: now } });
    const orders = await strapi.documents('api::pos-order.pos-order').findMany({ filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, daySessionId: { $eq: session.documentId } }, populate: { orderItems: true, payments: true }, pagination: { pageSize: 10000 } });
    const summary = buildEndOfDayReport(orders ?? [], session.date);
    await strapi.documents('api::pos-day-session.pos-day-session').update({ documentId: session.documentId, data: { salesSummary: summary } as any });
    writeAuditLog(strapi, restaurant.documentId, 'DAY_CLOSED', 'pos-day-session', session.documentId, { status: 'open' }, { status: 'closed', summary }, terminalIdentity(ctx).id ?? undefined);
    return ctx.send({ data: { ...updated, summary } });
  },

  // POST /pos/day-sessions/:date/reopen
  async reopenDaySession(ctx: any) {
    if (!requireCashierPermission(ctx, 'day.manage')) return;
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const latest = await latestDaySession(strapi, restaurant.documentId);
    if (!latest) return ctx.notFound('No POS day exists to reopen.');
    if (latest.status === 'open') return ctx.send({ data: latest });
    const reopenedAt = new Date().toISOString();
    const session = await strapi.documents('api::pos-day-session.pos-day-session').update({ documentId: latest.documentId, data: { status: 'open', closedAt: null, reopenedAt } });
    writeAuditLog(strapi, restaurant.documentId, 'DAY_REOPENED', 'pos-day-session', session.documentId, { status: 'closed' }, { status: 'open', reopenedAt }, terminalIdentity(ctx).id ?? undefined);
    return ctx.send({ data: session });
  },

  // GET /pos/reports/daily-summary?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
  async dailySummaryReport(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { dateFrom, dateTo } = ctx.query;
    if (!dateFrom || !dateTo) return ctx.badRequest('dateFrom and dateTo query params are required (YYYY-MM-DD)');

    const start = `${dateFrom}T00:00:00.000Z`;
    const end = `${dateTo}T23:59:59.999Z`;

    const [orders, sessions] = await Promise.all([
      strapi.documents('api::pos-order.pos-order').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          openedAt: { $gte: start, $lte: end },
        },
        populate: { orderItems: true, payments: true },
        pagination: { pageSize: 10000 },
      }),
      strapi.documents('api::pos-day-session.pos-day-session').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          date: { $gte: dateFrom, $lte: dateTo },
        },
        pagination: { pageSize: 1000 },
      }),
    ]);

    // Group orders by day
    const byDay = new Map<string, any[]>();
    for (const o of orders ?? []) {
      const day = (o.openedAt as string).slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day)!.push(o);
    }

    // Map sessions by date
    const sessionByDay = new Map<string, string>();
    for (const s of sessions ?? []) {
      sessionByDay.set(s.date as string, s.status as string);
    }

    // Build per-day summary rows
    const days: string[] = [];
    const from = new Date(`${dateFrom}T00:00:00.000Z`);
    const to = new Date(`${dateTo}T00:00:00.000Z`);
    for (let d = new Date(from); d <= to; d.setUTCDate(d.getUTCDate() + 1)) {
      days.push(d.toISOString().slice(0, 10));
    }

    const summary = days.map((day) => {
      const dayOrders = byDay.get(day) ?? [];
      const completed = dayOrders.filter((o: any) => !['voided'].includes(o.status));
      let grossRevenue = 0;
      for (const o of completed) {
        const items = (o.orderItems ?? []).filter((i: any) => i.status !== 'voided');
        for (const item of items) {
          const qty = item.quantity ?? 1;
          const price = parseFloat(item.unitPrice ?? '0');
          grossRevenue += qty * price;
        }
      }
      return {
        date: day,
        totalOrders: completed.length,
        grossRevenue: Math.round(grossRevenue * 100) / 100,
        netRevenue: Math.round(grossRevenue * 100) / 100,
        voidedOrders: dayOrders.filter((o: any) => o.status === 'voided').length,
        dayStatus: sessionByDay.get(day) ?? 'open',
      };
    });

    return ctx.send({ data: summary });
  },

  // POST /pos/bookings/:documentId/ensure-order
  // Idempotent: creates a POS order if none exists for this booking.
  // Use when booking was already 'arrived'/'seated' before the lifecycle feature existed.
  async ensureOrderForBooking(ctx: any) {
    const restaurant = await assertPosEnabled(ctx, strapi);
    if (!restaurant) return;

    const { documentId } = ctx.params;

    const booking = await (strapi as any).documents('api::booking.booking').findOne({
      documentId,
      populate: {
        restaurant: { fields: ['documentId'] },
        bookingTables: { populate: { table: true } },
        preOrderItems: { populate: { menuItem: { populate: ['variants'] }, variant: true } },
      },
      fields: ['documentId', 'status', 'people', 'comment', 'note'],
    });

    if (!booking || booking.restaurant?.documentId !== restaurant.documentId) {
      return ctx.notFound('Booking not found');
    }

    // Idempotency: skip if active order already exists
    const existing = await (strapi as any).documents('api::pos-order.pos-order').findMany({
      filters: {
        booking: { documentId: { $eq: documentId } },
        status: { $notIn: ['voided', 'closed'] },
      },
      limit: 1,
    });

    if (existing.length === 0) {
      const daySession = await latestDaySession(strapi, restaurant.documentId);
      if (!daySession || daySession.status !== 'open') return ctx.conflict('Start the POS day before creating orders.');
      const terminal = terminalIdentity(ctx);
      const sequence = await nextOrderNumber(strapi, restaurant, daySession, terminal);
      // Accept optional tableDocumentId in body as fallback when bookingTable relation is broken
      const { tableDocumentId: bodyTableId } = ctx.request.body ?? {};
      let table = booking.bookingTables?.[0]?.table ?? null;

      if (!table && bodyTableId) {
        // Verify table belongs to this restaurant
        const tables = await (strapi as any).documents('api::table.table').findMany({
          filters: {
            documentId: { $eq: bodyTableId },
            area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
          },
          fields: ['documentId', 'name'],
          pagination: { pageSize: 1 },
        });
        table = tables?.[0] ?? null;
      }

      if (!table) {
        return ctx.badRequest('Booking has no table assigned — assign a table first.');
      }

      const TAX_RATES: Record<string, number> = { standard: 0.20, reduced: 0.10, zero: 0.00 };
      const makeId = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const order = await (strapi as any).documents('api::pos-order.pos-order').create({
        data: {
          bookosId: makeId('pos'),
          status: 'open',
          covers: booking.people ?? 2,
          notes: booking.comment || booking.note || '',
          openedAt: new Date().toISOString(),
          ...sequence,
          daySessionId: daySession.documentId,
          terminalId: terminal.id,
          terminalName: terminal.name,
          restaurant: restaurant.documentId,
          table: table.documentId,
          booking: documentId,
        },
      });

      for (const item of booking.preOrderItems ?? []) {
        if (!item.menuItem) continue;
        const priceDelta = item.variant?.priceDelta ?? 0;
        const baseWithVariant = effectiveMenuItemBasePrice(item.menuItem, restaurant) + priceDelta;
        const unitPrice = item.menuItem.soldByWeight === true && item.weightGrams != null
          ? baseWithVariant * Number(item.weightGrams) / 1000 + selectedOptionTotal(item.selectedOptions)
          : baseWithVariant + selectedOptionTotal(item.selectedOptions);
        const taxRate = TAX_RATES[item.menuItem.taxClass ?? 'standard'] ?? 0.20;

        await (strapi as any).documents('api::pos-order-item.pos-order-item').create({
          data: {
            bookosId: makeId('poi'),
            order: order.documentId,
            menuItem: item.menuItem.documentId,
            variant: item.variant?.documentId ?? null,
            quantity: item.quantity ?? 1,
            weightGrams: item.weightGrams ?? null,
            weightIsEstimate: item.weightIsEstimate ?? (item.weightGrams != null),
            unitPrice,
            taxRate,
            modifiers: item.selectedOptions ?? [],
            course: item.course ?? 'main',
            notes: item.notes ?? '',
            status: 'pending',
          },
        });
      }
    }

    // Return the active order (populated)
    const orders = await (strapi as any).documents('api::pos-order.pos-order').findMany({
      filters: {
        booking: { documentId: { $eq: documentId } },
        status: { $notIn: ['voided', 'closed'] },
      },
      populate: { orderItems: { populate: { menuItem: true, variant: true } }, table: true },
      limit: 1,
    });

    return ctx.send({ data: orders[0] ?? null });
  },

  // ── Menu Photo Scan ──────────────────────────────────────────────────────

  async scanMenu(ctx) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return ctx.badRequest('OPENAI_API_KEY is not configured on the server.');

    const { images } = ctx.request.body as { images?: string[] };
    if (!Array.isArray(images) || images.length === 0) {
      return ctx.badRequest('Provide at least one base64 image.');
    }
    if (images.length > 8) {
      return ctx.badRequest('Maximum 8 images per scan.');
    }

    const SYSTEM_PROMPT = `You are a precise menu data extractor. Extract menu items from the restaurant menu image(s) provided.

CRITICAL RULES:
- Copy text EXACTLY as it appears on the menu. Never paraphrase, translate, or invent content.
- If a description is not present on the menu, set description to null.
- If a price is missing or you cannot read it confidently, set price to null.
- If you cannot read an item name clearly, skip that item entirely.
- Group items under their section/category headings exactly as shown.
- If no category heading exists for an item, use "Menu" as the default category name.
- Do not merge or split categories that appear separately on the menu.
- Use variants for sizes/styles of the same item. Use modifiers/options for add-ons, included choices, or meal-deal choices.
- If an item is an add-on, extra, or topping that cannot be ordered alone, set orderRole to "child_only".
- For child_only items, set extraAppliesToCategories to parent category names when it applies to a whole category, and extraAppliesToItems to exact parent item names when it only applies to specific items.
- For normal orderable items, set orderRole to "standalone" and omit the applies arrays.
- If no variants, modifiers, or options are listed for an item, return an empty array or omit that field.

Return ONLY valid JSON in this exact format, nothing else:
{
  "categories": [
    {
      "name": "string",
      "items": [
        {
          "name": "string",
          "description": "string | null",
          "price": "number | null",
          "orderRole": "standalone | child_only",
          "extraAppliesToCategories": ["string"],
          "extraAppliesToItems": ["string"],
          "variants": [{ "name": "string", "priceDelta": "number | null" }],
          "modifiers": [{ "name": "string", "priceDelta": "number | null" }],
          "options": [{ "name": "string", "priceDelta": "number | null" }]
        }
      ]
    }
  ]
}`;

    const imageContent = images.map((img) => ({
      type: 'image_url',
      image_url: { url: img, detail: 'high' },
    }));

    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: imageContent },
          ],
          max_tokens: 4096,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        strapi.log.error('[MenuScan] OpenAI error:', err);
        return ctx.internalServerError('AI scan failed. Check your OpenAI API key and quota.');
      }

      const json = await res.json() as any;
      const content = json.choices?.[0]?.message?.content ?? '{}';
      const parsed = JSON.parse(content);

      return ctx.send({ data: parsed });
    } catch (err) {
      strapi.log.error('[MenuScan] Unexpected error:', err);
      return ctx.internalServerError('AI scan failed.');
    }
  },

  // ── Menu Bulk Import ──────────────────────────────────────────────────────

  async bulkImportMenu(ctx) {
    const strapiInstance = strapi as any;

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const { categories } = ctx.request.body as {
      categories: Array<{
        name: string;
        items: Array<{
          name: string;
          description?: string | null;
          price?: number | null;
          orderRole?: 'standalone' | 'child_only';
          extraAppliesToCategories?: string[];
          extraAppliesToItems?: string[];
          variants?: Array<{ name: string; priceDelta?: number | null }>;
          modifiers?: Array<{ name: string; priceDelta?: number | null }>;
          options?: Array<{ name: string; priceDelta?: number | null }>;
        }>;
      }>;
    };

    if (!Array.isArray(categories) || categories.length === 0) {
      return ctx.badRequest('No categories provided.');
    }

    const bId = (prefix: string) =>
      `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    let categoriesCreated = 0;
    let itemsCreated = 0;
    let variantsCreated = 0;
    let modifiersCreated = 0;

    const normalizeOptionList = (input: unknown) => {
      if (!Array.isArray(input)) return [];
      return input
        .map((option: any) => {
          if (typeof option === 'string') {
            const name = option.trim();
            return name ? { name, priceDelta: 0 } : null;
          }
          const name = typeof option?.name === 'string' ? option.name.trim() : '';
          if (!name) return null;
          const priceDelta = Number(option.priceDelta ?? 0);
          return { name, priceDelta: Number.isFinite(priceDelta) ? priceDelta : 0 };
        })
        .filter(Boolean) as Array<{ name: string; priceDelta: number }>;
    };

    const normalizeStringList = (input: unknown) => {
      if (!Array.isArray(input)) return [];
      return input.map((value) => String(value ?? '').trim()).filter(Boolean);
    };

    for (const cat of categories) {
      if (!cat.name?.trim() || !Array.isArray(cat.items) || cat.items.length === 0) continue;

      // Find existing category by name (case-insensitive) or create it
      const existing = await strapiInstance.documents('api::menu-category.menu-category').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          name: { $eqi: cat.name.trim() },
        },
        fields: ['documentId'],
      });

      let categoryDoc: any;
      if (existing.length > 0) {
        categoryDoc = existing[0];
      } else {
        categoryDoc = await strapiInstance.documents('api::menu-category.menu-category').create({
          data: {
            bookosId: bId('mcat'),
            name: cat.name.trim(),
            sortOrder: 0,
            restaurant: restaurant.documentId,
          },
        });
        categoriesCreated++;
      }

      for (const item of cat.items) {
        if (!item.name?.trim()) continue;

        const existingItem = await strapiInstance.documents('api::menu-item.menu-item').findMany({
          filters: {
            restaurant: { documentId: { $eq: restaurant.documentId } },
            category: { documentId: { $eq: categoryDoc.documentId } },
            name: { $eqi: item.name.trim() },
          },
          fields: ['documentId'],
        });
        if (existingItem.length > 0) continue;

        const createdItem = await strapiInstance.documents('api::menu-item.menu-item').create({
          data: {
            bookosId: bId('mitem'),
            name: item.name.trim(),
            description: item.description?.trim() || null,
            basePrice: item.price ?? 0,
            orderRole: item.orderRole === 'child_only' ? 'child_only' : 'standalone',
            extraAppliesToCategories: normalizeStringList(item.extraAppliesToCategories),
            extraAppliesToItems: normalizeStringList(item.extraAppliesToItems),
            taxClass: 'standard',
            prepStation: 'none',
            isAvailable: true,
            sortOrder: 0,
            restaurant: restaurant.documentId,
            category: categoryDoc.documentId,
          },
        });
        itemsCreated++;

        for (const variant of normalizeOptionList(item.variants)) {
          await strapiInstance.documents('api::menu-item-variant.menu-item-variant').create({
            data: {
              bookosId: bId('mvar'),
              name: variant.name,
              priceDelta: variant.priceDelta,
              isAvailable: true,
              menuItem: createdItem.documentId,
            },
          });
          variantsCreated++;
        }

        const modifierInputs = [
          ...normalizeOptionList(item.modifiers),
          ...normalizeOptionList(item.options),
        ];
        const seenModifiers = new Set<string>();
        for (const modifier of modifierInputs) {
          const key = modifier.name.toLowerCase();
          if (seenModifiers.has(key)) continue;
          seenModifiers.add(key);
          await strapiInstance.documents('api::menu-modifier.menu-modifier').create({
            data: {
              bookosId: bId('mmod'),
              name: modifier.name,
              priceDelta: modifier.priceDelta,
              menuItem: createdItem.documentId,
            },
          });
          modifiersCreated++;
        }
      }
    }

    return ctx.send({ data: { categoriesCreated, itemsCreated, variantsCreated, modifiersCreated } });
  },
};
