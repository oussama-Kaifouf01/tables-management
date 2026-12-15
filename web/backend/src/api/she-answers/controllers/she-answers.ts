import { callerIdentityActivatedAt, callerIdFromDetails, enrichCallerIdentities, isFutureConversation, matchesConversation } from '../../../services/sheAnswersCallerIdentity';
import { provisionRestaurantAgent } from '../../../services/sheAnswersProvision';
import fs from 'fs';
import path from 'path';
import * as el from '../../../services/elevenlabs';
import { generateKnowledgeBaseText } from '../../../services/sheAnswersKnowledge';
import { buildAgentSystemPrompt } from '../../../services/sheAnswersPrompt';
import { buildSheAnswersServerTools, toElevenLabsWebhookTools } from '../../../services/sheAnswersTools';
import { triggerSheAnswersSync } from '../../../services/sheAnswersSync';
import { clearSheAnswersDebugLogs, listSheAnswersDebugLogs } from '../../../services/sheAnswersDebugLog';
import {
  clearSunmiDiagnosticLogs,
  listSunmiDiagnosticLogs,
  recordSunmiDiagnosticEvent,
  type SunmiDiagnosticLogEntry,
} from '../../../services/sunmiDiagnostics';
import { verifySunmiDeliverySecret } from '../../../services/sunmiDelivery';
import {
  ensureElevenLabsPhoneNumberId,
  listTwilioOwnedMessagingNumbersForAdmin,
  listTwilioOwnedPhoneNumbersForAdmin,
  withPhoneNumberProvisionLock,
} from '../../../services/sheAnswersPhoneNumbers';
import {
  DEFAULT_READY_TIME_MESSAGE_TEMPLATE,
  clearTwilioSmsDiagnosticLogs,
  listTwilioSmsDiagnosticLogs,
  sendReadyTimeSmsTest,
  handleWhatsappStatus,
} from '../../../services/twilioSmsDiagnostics';
import { PLAN_LIMITS, type Plan } from '../../../utils/planLimits';

const GLOBAL_CONFIG_PATH = path.join(__dirname, '../../../../config/sheAnswersGlobalConfig.json');

function loadGlobalConfig(): { promptTemplate: string; tools: any[] } {
  try {
    return JSON.parse(fs.readFileSync(GLOBAL_CONFIG_PATH, 'utf8'));
  } catch {
    return { promptTemplate: '', tools: [] };
  }
}

function saveGlobalConfig(config: { promptTemplate: string; tools: any[] }): void {
  fs.writeFileSync(GLOBAL_CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
}

function normalizeAdminPhoneNumber(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[^\d+]/g, '').trim() : '';
}

function normalizeSmsSender(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^\+?[\d\s().-]{6,20}$/.test(trimmed)) return normalizeAdminPhoneNumber(trimmed);
  const senderId = trimmed.replace(/\s+/g, ' ');
  return /^[A-Za-z0-9 +\-_&]{3,11}$/.test(senderId) && /[A-Za-z]/.test(senderId)
    ? senderId
    : '';
}

function smsSenderValidationMessage(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (normalizeSmsSender(value)) return null;
  return 'SMS sender must be a phone number or an approved alphanumeric Sender ID with 3-11 characters, at least one letter, and only letters, numbers, spaces, +, -, _, or &.';
}

function normalizeWhatsappSenderList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,]/)
      : [];

  return Array.from(
    new Set(
      raw
        .map((entry) => normalizeAdminPhoneNumber(entry))
        .filter(Boolean),
    ),
  );
}

function cleanCallerPhoneNumber(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || /^(unknown|anonymous|restricted|private|null)$/i.test(trimmed)) return null;
  return trimmed;
}

function getNestedString(source: any, pathParts: string[]): string | null {
  let current = source;
  for (const part of pathParts) {
    if (!current || typeof current !== 'object') return null;
    current = current[part];
  }
  return cleanCallerPhoneNumber(current);
}

function extractConversationPhoneNumber(conversation: any): string | null {
  const candidatePaths = [
    ['phoneNumber'],
    ['phone_number'],
    ['caller_number'],
    ['callerNumber'],
    ['caller_id'],
    ['callerId'],
    ['from_number'],
    ['fromNumber'],
    ['metadata', 'phoneNumber'],
    ['metadata', 'phone_number'],
    ['metadata', 'caller_number'],
    ['metadata', 'caller_id'],
    ['metadata', 'phone_call', 'caller_id'],
    ['metadata', 'phone_call', 'caller_number'],
    ['metadata', 'phone_call', 'external_number'],
    ['metadata', 'conversation_initiation_client_data', 'dynamic_variables', 'system__caller_id'],
    ['metadata', 'dynamic_variables', 'system__caller_id'],
    ['conversation_initiation_client_data', 'dynamic_variables', 'system__caller_id'],
    ['dynamic_variables', 'system__caller_id'],
  ];

  for (const pathParts of candidatePaths) {
    const value = getNestedString(conversation, pathParts);
    if (value) return value;
  }

  return null;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

const DEFAULT_PLATFORM_ADMIN_EMAILS = ['paulo@gmail.com'];

function getPlatformAdminEmails(): string[] {
  return Array.from(new Set([
    ...DEFAULT_PLATFORM_ADMIN_EMAILS,
    process.env.PLATFORM_ADMIN_EMAILS || '',
    process.env.PLATFORM_ADMIN_EMAIL || '',
    process.env.RECEIVER_RESTAURANT_SWITCHER_EMAILS || '',
  ]
    .join(',')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)));
}

async function assertPlatformAdmin(ctx: any): Promise<boolean> {
  const email = typeof ctx.state.user?.email === 'string'
    ? ctx.state.user.email.trim().toLowerCase()
    : '';
  const allowed = getPlatformAdminEmails();
  if (!email || allowed.length === 0 || !allowed.includes(email)) {
    ctx.forbidden('Platform admin only.');
    return false;
  }
  return true;
}

function getRequestIp(ctx: any): string | null {
  const forwardedFor = ctx.get?.('x-forwarded-for');
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0].trim();
  }
  return ctx.ip ?? null;
}

const DISPATCH_OK_EVENTS = new Set([
  'server_ws_dispatch',
  'server_native_fcm_sent',
  'server_push_sent',
]);

const DISPATCH_FAIL_EVENTS = new Set([
  'server_ws_dispatch_failed',
  'server_ws_no_connected_device',
  'server_push_no_registered_device',
  'server_native_fcm_failed',
  'server_native_fcm_skipped',
  'server_push_invalid_token',
  'server_push_failed',
]);

const DEVICE_RECEIVED_EVENTS = new Set([
  'client_order_event_received',
  'client_push_received',
  'client_native_alarm_ack',
]);

const PRINT_OK_EVENTS = new Set(['client_auto_print_succeeded']);
const PRINT_FAIL_EVENTS = new Set(['client_auto_print_failed']);
const PRINT_SKIP_EVENTS = new Set(['client_auto_print_skipped']);
const SEEN_OK_EVENTS = new Set(['client_order_mark_seen_succeeded']);
const ACTIVE_ORDER_STATUSES = ['request', 'approved', 'arrived', 'in_delivery'];

function mostRecentEvent(events: SunmiDiagnosticLogEntry[], types: Set<string>) {
  return events.find((entry) => types.has(entry.eventType)) ?? null;
}

function makeMonitorStage(
  status: 'ok' | 'fail' | 'waiting' | 'skipped' | 'unknown',
  label: string,
  event?: SunmiDiagnosticLogEntry | null,
  message?: string,
) {
  return {
    status,
    label,
    at: event?.timestamp ?? null,
    eventType: event?.eventType ?? null,
    message: event?.message ?? message ?? null,
    deviceName: event?.deviceName ?? null,
    deviceId: event?.deviceId ?? null,
  };
}

function summarizeOrderDelivery(order: any, events: SunmiDiagnosticLogEntry[], nowMs: number) {
  const createdMs = new Date(order.createdAt).getTime();
  const ageMinutes = Number.isFinite(createdMs) ? Math.max(0, Math.floor((nowMs - createdMs) / 60000)) : 0;

  const dispatchOk = mostRecentEvent(events, DISPATCH_OK_EVENTS);
  const dispatchFail = mostRecentEvent(events, DISPATCH_FAIL_EVENTS);
  const received = mostRecentEvent(events, DEVICE_RECEIVED_EVENTS);
  const printOk = mostRecentEvent(events, PRINT_OK_EVENTS);
  const printFail = mostRecentEvent(events, PRINT_FAIL_EVENTS);
  const printSkipped = mostRecentEvent(events, PRINT_SKIP_EVENTS);
  const seenEvent = mostRecentEvent(events, SEEN_OK_EVENTS);

  const dispatchStage = dispatchOk
    ? makeMonitorStage('ok', 'Backend dispatched', dispatchOk)
    : dispatchFail
      ? makeMonitorStage('fail', 'Dispatch failed', dispatchFail)
      : makeMonitorStage(ageMinutes >= 1 ? 'waiting' : 'unknown', 'Dispatch pending', null, 'No dispatch event recorded yet.');

  const receiveStage = received
    ? makeMonitorStage('ok', 'Device received', received)
    : makeMonitorStage(ageMinutes >= 2 ? 'fail' : 'waiting', 'No device receipt', null, 'No Sunmi device receipt has been recorded for this order.');

  const seenStage = order.seenByRestaurant === true || seenEvent
    ? makeMonitorStage('ok', 'Restaurant saw order', seenEvent, 'Order is marked seen by restaurant.')
    : makeMonitorStage(ageMinutes >= 2 ? 'fail' : 'waiting', 'Not seen', null, 'Order is not marked seen by restaurant.');

  const printStage = printOk
    ? makeMonitorStage('ok', 'Printed', printOk)
    : printFail
      ? makeMonitorStage('fail', 'Print failed', printFail)
      : printSkipped
        ? makeMonitorStage('skipped', 'Print skipped', printSkipped)
        : makeMonitorStage(ageMinutes >= 5 ? 'waiting' : 'unknown', 'No print confirmation', null, 'No print success, failure, or skip event has been recorded.');

  let severity: 'healthy' | 'warning' | 'critical' = 'healthy';
  let reason = 'Order delivery looks healthy.';
  if (dispatchStage.status === 'fail' && !dispatchOk) {
    severity = 'critical';
    reason = dispatchStage.message ?? 'Backend could not dispatch the order.';
  } else if (receiveStage.status === 'fail' || seenStage.status === 'fail') {
    severity = 'critical';
    reason = 'Restaurant device has not confirmed receiving or seeing the order.';
  } else if (printStage.status === 'fail') {
    severity = 'warning';
    reason = printStage.message ?? 'Order reached the device, but printing failed.';
  } else if (printStage.status === 'waiting') {
    severity = 'warning';
    reason = 'Order was delivered, but there is no print confirmation yet.';
  } else if (dispatchStage.status === 'waiting' || receiveStage.status === 'waiting' || seenStage.status === 'waiting') {
    severity = 'warning';
    reason = 'Order is still waiting for delivery confirmation.';
  }

  return {
    severity,
    reason,
    ageMinutes,
    stages: {
      orderCreated: makeMonitorStage('ok', 'Order created', null, 'Order exists in Strapi.'),
      backendDispatch: dispatchStage,
      deviceReceived: receiveStage,
      restaurantSeen: seenStage,
      print: printStage,
    },
  };
}

function summarizeRestaurantOrders(args: {
  restaurants: any[];
  orders: any[];
  diagnosticsByOrder: Map<string, SunmiDiagnosticLogEntry[]>;
  nowMs: number;
}) {
  const byRestaurant = new Map<string, any>();
  for (const restaurant of args.restaurants ?? []) {
    if (!restaurant?.documentId) continue;
    byRestaurant.set(restaurant.documentId, {
      restaurant: {
        documentId: restaurant.documentId,
        name: restaurant.name ?? null,
        slug: restaurant.slug ?? null,
        phone: restaurant.phone ?? null,
      },
      activeOrders: 0,
      requestOrders: 0,
      approvedOrders: 0,
      readyOrders: 0,
      deliveryOrders: 0,
      unseenOrders: 0,
      healthyOrders: 0,
      warningOrders: 0,
      criticalOrders: 0,
      successPercent: null,
      latestOrderAt: null,
      latestFailureAt: null,
      latestFailureReason: null,
      currentOrders: [],
    });
  }

  for (const order of args.orders ?? []) {
    const restaurantDocumentId = order.restaurant?.documentId;
    if (!restaurantDocumentId) continue;
    const row = byRestaurant.get(restaurantDocumentId);
    if (!row) continue;

    const events = args.diagnosticsByOrder.get(order.documentId) ?? [];
    const summary = summarizeOrderDelivery(order, events, args.nowMs);
    row.activeOrders += 1;
    if (order.status === 'request') row.requestOrders += 1;
    if (order.status === 'approved') row.approvedOrders += 1;
    if (order.status === 'arrived') row.readyOrders += 1;
    if (order.fulfillmentMethod === 'delivery' || order.status === 'in_delivery') row.deliveryOrders += 1;
    if (order.seenByRestaurant !== true) row.unseenOrders += 1;
    if (summary.severity === 'healthy') row.healthyOrders += 1;
    if (summary.severity === 'warning') row.warningOrders += 1;
    if (summary.severity === 'critical') row.criticalOrders += 1;

    if (!row.latestOrderAt || new Date(order.createdAt).getTime() > new Date(row.latestOrderAt).getTime()) {
      row.latestOrderAt = order.createdAt;
    }
    if (summary.severity !== 'healthy') {
      const failureAt = order.updatedAt ?? order.createdAt;
      if (!row.latestFailureAt || new Date(failureAt).getTime() > new Date(row.latestFailureAt).getTime()) {
        row.latestFailureAt = failureAt;
        row.latestFailureReason = summary.reason;
      }
    }
    if (row.currentOrders.length < 5) {
      row.currentOrders.push({
        orderDocumentId: order.documentId,
        createdAt: order.createdAt,
        status: order.status ?? null,
        source: order.source ?? null,
        fulfillmentMethod: order.fulfillmentMethod ?? null,
        asap: order.asap === true,
        seenByRestaurant: order.seenByRestaurant === true,
        guestName: order.guest?.name ?? null,
        itemCount: (order.preOrderItems ?? []).reduce(
          (sum: number, item: any) => sum + (Number(item.quantity) || 1),
          0,
        ),
        severity: summary.severity,
        reason: summary.reason,
      });
    }
  }

  return Array.from(byRestaurant.values())
    .map((row) => ({
      ...row,
      successPercent: row.activeOrders > 0
        ? Math.round((row.healthyOrders / row.activeOrders) * 100)
        : null,
    }))
    .sort((a, b) => {
      if (a.criticalOrders !== b.criticalOrders) return b.criticalOrders - a.criticalOrders;
      if (a.warningOrders !== b.warningOrders) return b.warningOrders - a.warningOrders;
      if (a.activeOrders !== b.activeOrders) return b.activeOrders - a.activeOrders;
      return String(a.restaurant.name ?? '').localeCompare(String(b.restaurant.name ?? ''));
    });
}

async function getCallerRestaurant(ctx: any, strapiInstance: any) {
  const restaurants = await strapiInstance
    .documents('api::restaurant.restaurant')
    .findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: [
        'documentId',
        'name',
        'slug',
        'phone',
        'languageCode',
        'sheAnswersMood',
        'sheAnswersAllowBookings',
        'sheAnswersAllowOrders',
        'sheAnswersAllowPromptOverwrite',
        'timezoneId',
        'elevenlabsAgentId',
        'elevenlabsPhoneNumberId',
        'sheAnswersPhoneNumber',
        'elevenlabsKnowledgeBaseId',
        'plan',
        'sheAnswersTestCallsUsed',
      ],
      populate: { address: true },
    });
  return restaurants?.[0] ?? null;
}

function buildServerTools(
  strapiPublicBase: string,
  restaurantSlug: string,
  options: { allowBookings?: boolean; allowOrders?: boolean } = {},
) {
  const tools: el.ElevenLabsServerTool[] = [];

  if (options.allowBookings === true) {
    tools.push(
    {
      name: 'check_availability',
      description: `Check available booking time slots for a given date and party size. Always call this before confirming a time slot. The restaurant slug is always "${restaurantSlug}" — do not ask the caller for it.`,
      url: `${strapiPublicBase}/api/public/availability`,
      method: 'GET' as const,
      parameters: [
        {
          name: 'slug',
          type: 'string' as const,
          description: `Restaurant slug — always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'people',
          type: 'number' as const,
          description: 'Number of guests',
          required: true,
        },
        {
          name: 'time',
          type: 'string' as const,
          description:
            "Caller's preferred time in HH:MM 24-hour format. " +
            'The response will include data.requestedSlot: the specific table/combination available at that time (null if that time is fully booked). ' +
            'data.availableSlots always contains all available times for fallback.',
          required: false,
        },
      ],
    });
    tools.push({
      name: 'create_booking',
      description: `Create a reservation after confirming all details with the guest. Always call check_availability first. The restaurantSlug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/reservations`,
      method: 'POST' as const,
      parameters: [
        {
          name: 'restaurantSlug',
          type: 'string' as const,
          description: `Restaurant slug — always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'time',
          type: 'string' as const,
          description: 'Time in HH:MM 24-hour format',
          required: true,
        },
        {
          name: 'people',
          type: 'number' as const,
          description: 'Number of guests',
          required: true,
        },
        {
          name: 'guestName',
          type: 'string' as const,
          description: "Guest's full name",
          required: true,
        },
        {
          name: 'guestPhone',
          type: 'string' as const,
          description: "Guest's phone number. You do NOT have access to the caller's number — you MUST explicitly ask the guest for their phone number before calling this tool.",
          required: true,
        },
        {
          name: 'guestEmail',
          type: 'string' as const,
          description: "Guest's email address (optional)",
          required: false,
        },
        {
          name: 'message',
          type: 'string' as const,
          description: 'Special requests or notes from the guest (optional)',
          required: false,
        },
        {
          name: 'source',
          type: 'string' as const,
          description: 'Booking source — always use the value: she_answers',
          required: true,
        },
        {
          name: 'acceptedTerms',
          type: 'boolean' as const,
          description: 'Terms acceptance — always use the value: true',
          required: true,
        },
        {
          name: 'tableDocumentIds',
          type: 'string' as const,
          description:
            'Comma-separated table documentId(s) from check_availability. ' +
            'Use the exact tableDocumentIds value from the chosen entry in data.availableSlots.',
          required: true,
        },
      ],
    });
  }

  if (options.allowOrders === true) {
    tools.push({
      name: 'get_menu',
      description: `Fetch the compact live menu for this restaurant. An unfiltered call returns the entire available menu in one response, regardless of page or pageSize, and meta.hasMore is false. Use q or category to narrow the menu for a targeted lookup; those filtered results may be paginated, so use page when meta.hasMore is true. Returns data[].id, name, description, price, optional regularPrice and promotion, includes, variants, and optionGroupId, plus top-level optionGroups. Use description to answer questions about an item's ingredients or composition; it is null when the restaurant has not supplied one. Treat price as the current price to quote and charge. When promotion is present, regularPrice is the non-promotional price and promotion.label describes the active offer. Always call this before answering questions about menu prices, discounts, promotions, ingredients, or composition, and before discussing menu items or creating an order. If the caller asks about a weekday offer, include the date when known and use the returned price; do not quote regularPrice as the current price while promotion is active. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/agent-menu`,
      method: 'GET' as const,
      parameters: [
        {
          name: 'slug',
          type: 'string' as const,
          description: `Restaurant slug - always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Order date in YYYY-MM-DD format when known, used for weekday promotions',
          required: false,
        },
        {
          name: 'q',
          type: 'string' as const,
          description: 'Optional search text for an item, deal, topping, or menu section, e.g. "arancini", "dessert", "pizza"',
          required: false,
        },
        {
          name: 'category',
          type: 'string' as const,
          description: 'Optional category/section name from meta.categories, e.g. "Pizza", "Desserts", "Drinks"',
          required: false,
        },
        {
          name: 'page',
          type: 'number' as const,
          description: 'Optional page number for filtered searches when meta.hasMore is true; ignored for a full-menu request.',
          required: false,
        },
        {
          name: 'pageSize',
          type: 'number' as const,
          description: 'Optional page size for filtered searches, maximum 250; ignored for a full-menu request.',
          required: false,
        },
      ],
    });
    tools.push({
      name: 'check_order_availability',
      description: `Check pickup or delivery order time slots for a date, including ASAP availability. For ASAP, use currentDate returned by check_order_settings and proceed only when data.asapAvailable is true. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/order-availability`,
      method: 'GET' as const,
      parameters: [
        {
          name: 'slug',
          type: 'string' as const,
          description: `Restaurant slug - always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'fulfillmentMethod',
          type: 'string' as const,
          description: 'Use "pickup" for collection or "delivery" for delivery',
          required: true,
        },
      ],
    });
    tools.push({
      name: 'create_order',
      description: `Create a pickup or delivery menu order after confirming all details with the caller. Always call get_menu first. The restaurantSlug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/orders`,
      method: 'POST' as const,
      parameters: [
        {
          name: 'restaurantSlug',
          type: 'string' as const,
          description: `Restaurant slug - always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Order date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'time',
          type: 'string' as const,
          description: 'Pickup or delivery time in HH:MM 24-hour format',
          required: true,
        },
        {
          name: 'people',
          type: 'number' as const,
          description: 'Always use 1 for menu orders',
          required: true,
        },
        {
          name: 'bookingKind',
          type: 'string' as const,
          description: 'Always use "order"',
          required: true,
        },
        {
          name: 'fulfillmentMethod',
          type: 'string' as const,
          description: 'Use "pickup" or "delivery"',
          required: true,
        },
        {
          name: 'asap',
          type: 'boolean' as const,
          description: 'true when the caller asked for ASAP, otherwise false',
          required: false,
        },
        {
          name: 'guestName',
          type: 'string' as const,
          description: "Guest's full name",
          required: true,
        },
        {
          name: 'guestPhone',
          type: 'string' as const,
          description: "Guest's phone number",
          required: true,
        },
        {
          name: 'guestEmail',
          type: 'string' as const,
          description: "Guest's email address (optional)",
          required: false,
        },
        {
          name: 'deliveryAddress',
          type: 'string' as const,
          description: 'Full delivery address. Required for delivery orders.',
          required: false,
        },
        {
          name: 'deliveryLocation',
          type: 'string' as const,
          description: 'Optional map link or delivery location detail',
          required: false,
        },
        {
          name: 'message',
          type: 'string' as const,
          description: 'Order notes or special requests (optional)',
          required: false,
        },
        {
          name: 'source',
          type: 'string' as const,
          description: 'Always use "she_answers"',
          required: true,
        },
        {
          name: 'acceptedTerms',
          type: 'boolean' as const,
          description: 'Always use true',
          required: true,
        },
        {
          name: 'preOrderItems',
          type: 'string' as const,
          description:
            'JSON string array of order items. Example: [{"menuItemDocumentId":"MABC123","quantity":2,"notes":"No onions"}], where menuItemDocumentId is the short item id from get_menu. For variants use the short variantDocumentId from get_menu variants. For meal deals, modifiers, toppings, extras, or chosen included items under the parent item, use [{"menuItemDocumentId":"MABC123","quantity":1,"selectedOptions":[{"name":"Add Pepperoni"}]}]. Never send toppings/extras as standalone parent items. Use notes for removals or item-specific notes.',
          required: true,
        },
      ],
    });
  }

  return tools;
}

// ----------------------------------------------------------------
// Controller
// ----------------------------------------------------------------

export default {

  // POST /api/she-answers/provision
  async provision(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is already provisioned for this restaurant.');
    }

    const body = ctx.request.body ?? {};
    for (const key of ['allowOrders', 'allowBookings']) {
      if (body[key] !== undefined && typeof body[key] !== 'boolean') return ctx.badRequest(`${key} must be a boolean.`);
    }
    const allowOrders = body.allowOrders ?? (restaurant.sheAnswersAllowOrders === true);
    const allowBookings = body.allowBookings ?? (restaurant.sheAnswersAllowBookings === true);
    if (!allowOrders && !allowBookings) {
      return ctx.badRequest('Select phone orders or reservations before activating the agent.');
    }
    const voiceId: string | undefined = (ctx.request.body as any)?.voiceId || undefined;
    const agent_id = await provisionRestaurantAgent(strapiInstance, restaurant.documentId, {
      voiceId, allowOrders, allowBookings, promptTemplate: loadGlobalConfig().promptTemplate,
    });

    ctx.status = 201;
    return {
      data: {
        agentId: agent_id,
        phoneNumber: null,
        message: 'SheAnswers provisioned successfully.',
      },
    };
  },

  // POST /api/she-answers/deprovision
  async deprovision(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    // Unassign phone number first
    if (restaurant.elevenlabsPhoneNumberId) {
      await el.unassignPhoneNumber(restaurant.elevenlabsPhoneNumberId);
    }

    // Delete the agent
    await el.deleteAgent(restaurant.elevenlabsAgentId);

    // Clear all ElevenLabs fields on the restaurant
    await strapiInstance.documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: {
        elevenlabsAgentId: null,
        elevenlabsPhoneNumberId: null,
        sheAnswersPhoneNumber: null,
        elevenlabsKnowledgeBaseId: null,
        featureSheAnswers: false,
      },
    });

    return { data: { message: 'SheAnswers deprovisioned successfully.' } };
  },

  // POST /api/she-answers/sync
  async sync(ctx: any) {
    const strapiInstance = strapi as any;
    console.log('[sync] start');

    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    console.log('[sync] restaurant:', restaurant.slug, '| agentId:', restaurant.elevenlabsAgentId, '| kbId:', restaurant.elevenlabsKnowledgeBaseId);

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const strapiPublicBase = process.env.STRAPI_PUBLIC_URL ?? 'http://localhost:1337';
    const serverTools = buildSheAnswersServerTools(strapiPublicBase, restaurant.slug, {
      allowBookings: restaurant.sheAnswersAllowBookings === true,
      allowOrders: restaurant.sheAnswersAllowOrders === true,
    });

    const elTools = toElevenLabsWebhookTools(serverTools);
    console.log(
      '[sync] flags:',
      { allowBookings: restaurant.sheAnswersAllowBookings === true, allowOrders: restaurant.sheAnswersAllowOrders === true },
      '| tools:',
      elTools.map((tool) => tool.name),
    );

    // Load full data for KB generation
    console.log('[sync] loading full restaurant data...');
    const fullRestaurant = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findOne({
        documentId: restaurant.documentId,
        populate: {
          openingHours: { populate: { areas: true } },
          areas: { populate: { tables: true } },
          address: true,
        },
      });
    console.log('[sync] full restaurant loaded');

    const knowledgeText = generateKnowledgeBaseText(fullRestaurant);
    const allowPromptOverwrite = (restaurant as any).sheAnswersAllowPromptOverwrite !== false;
    const systemPrompt = allowPromptOverwrite
      ? buildAgentSystemPrompt({
          name: restaurant.name,
          slug: restaurant.slug,
          phone: restaurant.phone,
          languageCode: restaurant.languageCode,
          mood: (restaurant as any).sheAnswersMood ?? 'professional',
          allowBookings: restaurant.sheAnswersAllowBookings === true,
          allowOrders: restaurant.sheAnswersAllowOrders === true,
          promptTemplate: loadGlobalConfig().promptTemplate,
        })
      : null;

    // 1. Update tools
    console.log('[sync] updating tools...');
    await el.updateAgentTools(restaurant.elevenlabsAgentId, elTools);
    console.log('[sync] tools updated');

    // 2. Update system prompt when the restaurant allows backend-owned prompts.
    if (systemPrompt) {
      console.log('[sync] updating system prompt...');
      await el.updateAgentSystemPrompt(restaurant.elevenlabsAgentId, systemPrompt);
      console.log('[sync] system prompt updated');
    } else {
      console.log('[sync] prompt overwrite disabled; skipped system prompt update');
    }

    // 3. Replace knowledge base — fetch current KB IDs live from EL to avoid a DB write
    console.log('[sync] fetching agent from EL to get current KB docs...');
    const agentDetail = await el.getAgent(restaurant.elevenlabsAgentId);
    const kbDocs = agentDetail.conversation_config?.agent?.prompt?.knowledge_base ?? [];
    console.log('[sync] current KB docs:', kbDocs.map((d: any) => d.id));

    // Delete all existing KB docs
    for (const doc of kbDocs) {
      console.log('[sync] deleting KB doc:', doc.id);
      await el.deleteKnowledgeBaseDoc(doc.id);
    }

    // Upload fresh KB
    console.log('[sync] uploading new KB...');
    await el.addKnowledgeBase(restaurant.elevenlabsAgentId, `${restaurant.name} Info`, knowledgeText);
    console.log('[sync] KB uploaded');

    console.log('[sync] done');
    return { data: { message: 'Agent tools, system prompt, and knowledge base synced successfully.' } };
  },

  // GET /api/she-answers/conversations?cursor=&pageSize=
  async listConversations(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const activatedAt = await callerIdentityActivatedAt(strapiInstance);
    const { cursor, pageSize, orderDate } = ctx.query as { cursor?: string; pageSize?: string; orderDate?: string };
    const parsedPageSize = Math.max(1, Math.min(100, Number.parseInt(pageSize ?? '20', 10) || 20));
    const shouldSearchOrderDate = typeof orderDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(orderDate);

    // Match new calls by stored conversation ID; retain legacy time-window links before activation.
    const since = new Date();
    since.setDate(since.getDate() - 90);
    const sheBookings = await strapiInstance
      .documents('api::booking.booking')
      .findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          source: { $eq: 'she_answers' },
          ...(shouldSearchOrderDate
            ? { date: { $eq: orderDate } }
            : { createdAt: { $gte: since.toISOString() } }),
        },
        fields: ['documentId', 'createdAt', 'date', 'time', 'people', 'metadata'],
        populate: { guest: true },
        pagination: { pageSize: shouldSearchOrderDate ? 500 : 200 },
      });
    const sheOrders = await strapiInstance
      .documents('api::customer-order.customer-order')
      .findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          source: { $eq: 'she_answers' },
          ...(shouldSearchOrderDate
            ? { date: { $eq: orderDate } }
            : { createdAt: { $gte: since.toISOString() } }),
        },
        fields: ['documentId', 'createdAt', 'date', 'time', 'fulfillmentMethod', 'metadata'],
        populate: { guest: true },
        pagination: { pageSize: shouldSearchOrderDate ? 500 : 200 },
      });

    const orderMatchIds = new Set((sheOrders ?? []).map((order: any) => order.documentId));
    const collectedConversations: any[] = [];
    let nextCursor = cursor;
    let result: any = { conversations: [], next_cursor: undefined };

    // Normal SheAnswers page: fetch one page. Orders page with orderDate: walk cursor pages
    // until all selected-day AI orders have been linked or conversation history is older than
    // the earliest possible selected-day creation window.
    const minOrderCreatedMs = shouldSearchOrderDate && (sheOrders ?? []).length > 0
      ? Math.min(...(sheOrders ?? []).map((order: any) => new Date(order.createdAt).getTime()))
      : 0;
    const stopBeforeMs = minOrderCreatedMs > 0 ? minOrderCreatedMs - 10 * 60_000 : 0;
    const maxPages = shouldSearchOrderDate ? 25 : 1;

    for (let page = 0; page < maxPages; page += 1) {
      result = await el.listConversations(
        restaurant.elevenlabsAgentId,
        nextCursor,
        shouldSearchOrderDate ? Math.max(parsedPageSize, 100) : parsedPageSize,
      );

      const pageConversations = result.conversations ?? [];
      collectedConversations.push(...pageConversations);
      nextCursor = result.next_cursor;

      if (!shouldSearchOrderDate || pageConversations.length === 0 || !nextCursor) break;

      const linkedOrderIds = new Set(
        collectedConversations.flatMap((convo: any) => {
          return (sheOrders ?? [])
            .filter((order: any) => {
              return matchesConversation(order, convo, activatedAt);
            })
            .map((order: any) => order.documentId);
        }),
      );

      if (orderMatchIds.size > 0 && [...orderMatchIds].every((id) => linkedOrderIds.has(id))) break;

      const oldestStartMs = Math.min(
        ...pageConversations
          .map((convo: any) => Number(convo.start_time_unix_secs ?? 0) * 1000)
          .filter((ms: number) => ms > 0),
      );
      if (Number.isFinite(oldestStartMs) && stopBeforeMs > 0 && oldestStartMs < stopBeforeMs) break;
    }

    const visibleConversations = shouldSearchOrderDate
      ? collectedConversations.filter((convo: any) => (sheOrders ?? []).some((order: any) => matchesConversation(order, convo, activatedAt)))
      : collectedConversations;
    const conversationsWithPhone = await enrichCallerIdentities(
      visibleConversations.map((convo: any) => ({ ...convo, phoneNumber: extractConversationPhoneNumber(convo) })),
      restaurant.elevenlabsAgentId,
      activatedAt,
    );

    const enriched = conversationsWithPhone.map((convo: any) => {
      const matched = (sheBookings ?? []).find((b: any) => {
        return matchesConversation(b, convo, activatedAt);
      });
      if (!matched) return convo;
      const linkedBooking = {
        documentId: matched.documentId,
        guestName: matched.guest?.name ?? 'Guest',
        guestPhone: matched.guest?.phone ?? null,
        date: matched.date,
        time: matched.time,
        people: matched.people,
      };
      return {
        ...convo,
        phoneNumber: convo.callerIdentityVersion === 1 ? convo.phoneNumber : convo.phoneNumber ?? linkedBooking.guestPhone,
        linkedBooking,
      };
    }).map((convo: any) => {
      const matched = (sheOrders ?? []).find((o: any) => {
        return matchesConversation(o, convo, activatedAt);
      });
      if (!matched) return convo;
      return {
        ...convo,
        linkedOrder: {
          documentId: matched.documentId,
          guestName: matched.guest?.name ?? 'Guest',
          guestPhone: matched.guest?.phone ?? null,
          date: matched.date,
          time: matched.time,
          fulfillmentMethod: matched.fulfillmentMethod,
        },
        phoneNumber: convo.callerIdentityVersion === 1 ? convo.phoneNumber : convo.phoneNumber ?? matched.guest?.phone ?? null,
      };
    });

    return { data: { conversations: enriched, next_cursor: nextCursor } };
  },

  // GET /api/she-answers/conversations/:conversationId
  async getConversation(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const { conversationId } = ctx.params;
    const raw = await el.getConversationTranscript(conversationId) as any;

    // Security: ensure this conversation belongs to this restaurant's agent
    if (raw.agent_id !== restaurant.elevenlabsAgentId) {
      return ctx.forbidden('This conversation does not belong to your restaurant.');
    }

    // ElevenLabs detail endpoint nests timing fields inside `metadata` (unlike the list endpoint)
    const startTimeSecs: number =
      raw.start_time_unix_secs ??
      raw.metadata?.start_time_unix_secs ??
      0;
    const durationSecs: number =
      raw.call_duration_secs ??
      raw.metadata?.call_duration_secs ??
      0;
    const callSuccessful: string =
      raw.call_successful ??
      raw.analysis?.call_successful ??
      'unknown';

    const activatedAt = await callerIdentityActivatedAt(strapiInstance);
    const useCallerIdentity = isFutureConversation(raw, activatedAt);
    // Normalize to a flat shape the frontend expects
    const detail = {
      ...raw,
      ...(useCallerIdentity ? { callerIdentityVersion: 1, phoneNumber: callerIdFromDetails(raw) } : {}),
      start_time_unix_secs: startTimeSecs,
      call_duration_secs: durationSecs,
      call_successful: callSuccessful,
    };

    // Attach linked booking/order via time-window matching (only if we have valid timestamps)
    let linkedBooking: object | undefined;
    let linkedOrder: object | undefined;
    if (startTimeSecs > 0) {
      const startMs = startTimeSecs * 1000;
      const endMs = (startTimeSecs + durationSecs + 120) * 1000;
      const sheBookings = await strapiInstance
        .documents('api::booking.booking')
        .findMany({
          filters: {
            restaurant: { documentId: { $eq: restaurant.documentId } },
            source: { $eq: 'she_answers' },
            createdAt: {
              $gte: new Date(startMs - 5000).toISOString(),
              $lte: new Date(endMs).toISOString(),
            },
          },
          fields: ['documentId', 'createdAt', 'date', 'time', 'people', 'metadata'],
          populate: { guest: true },
          pagination: { pageSize: useCallerIdentity ? 200 : 5 },
        });
      const matched = useCallerIdentity
        ? (sheBookings ?? []).find((record: any) => matchesConversation(record, detail, activatedAt))
        : (sheBookings ?? [])[0];
      if (matched) {
        linkedBooking = {
          documentId: matched.documentId,
          guestName: matched.guest?.name ?? 'Guest',
          date: matched.date,
          time: matched.time,
          people: matched.people,
        };
      }
      const sheOrders = await strapiInstance
        .documents('api::customer-order.customer-order')
        .findMany({
          filters: {
            restaurant: { documentId: { $eq: restaurant.documentId } },
            source: { $eq: 'she_answers' },
            createdAt: {
              $gte: new Date(startMs - 5000).toISOString(),
              $lte: new Date(endMs).toISOString(),
            },
          },
          fields: ['documentId', 'createdAt', 'date', 'time', 'fulfillmentMethod', 'metadata'],
          populate: { guest: true },
          pagination: { pageSize: useCallerIdentity ? 200 : 5 },
        });
      const matchedOrder = useCallerIdentity
        ? (sheOrders ?? []).find((record: any) => matchesConversation(record, detail, activatedAt))
        : (sheOrders ?? [])[0];
      if (matchedOrder) {
        linkedOrder = {
          documentId: matchedOrder.documentId,
          guestName: matchedOrder.guest?.name ?? 'Guest',
          date: matchedOrder.date,
          time: matchedOrder.time,
          fulfillmentMethod: matchedOrder.fulfillmentMethod,
        };
      }
    }

    return { data: { ...detail, ...(linkedBooking ? { linkedBooking } : {}), ...(linkedOrder ? { linkedOrder } : {}) } };
  },

  // GET /api/she-answers/agent-config
  async getAgentConfig(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) return ctx.badRequest('SheAnswers is not provisioned.');

    const agent = await el.getAgent(restaurant.elevenlabsAgentId);
    const strapiPublicBase = process.env.STRAPI_PUBLIC_URL ?? 'http://localhost:1337';
    const expectedTools = buildSheAnswersServerTools(strapiPublicBase, restaurant.slug, {
      allowBookings: restaurant.sheAnswersAllowBookings === true,
      allowOrders: restaurant.sheAnswersAllowOrders === true,
    });
    const liveTools = agent.conversation_config?.agent?.prompt?.tools ?? [];
    return {
      data: {
        firstMessage: agent.conversation_config?.agent?.first_message ?? '',
        voiceId: agent.conversation_config?.tts?.voice_id ?? '',
        mood: (restaurant as any).sheAnswersMood ?? 'professional',
        allowBookings: restaurant.sheAnswersAllowBookings === true,
        allowOrders: restaurant.sheAnswersAllowOrders === true,
        allowPromptOverwrite: (restaurant as any).sheAnswersAllowPromptOverwrite !== false,
        expectedToolNames: expectedTools.map((tool) => tool.name),
        liveToolNames: liveTools.map((tool: any) => tool.name).filter(Boolean),
      },
    };
  },

  // PATCH /api/she-answers/agent-config
  async updateAgentConfig(ctx: any) {
    const { firstMessage, voiceId, mood, allowBookings, allowOrders, allowPromptOverwrite } = ctx.request.body as {
      firstMessage?: string;
      voiceId?: string;
      mood?: string;
      allowBookings?: boolean;
      allowOrders?: boolean;
      allowPromptOverwrite?: boolean;
    };

    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) return ctx.badRequest('SheAnswers is not provisioned.');

    const nextAllowBookings = allowBookings ?? (restaurant.sheAnswersAllowBookings === true);
    const nextAllowOrders = allowOrders ?? (restaurant.sheAnswersAllowOrders === true);
    const nextAllowPromptOverwrite = allowPromptOverwrite ?? ((restaurant as any).sheAnswersAllowPromptOverwrite !== false);

    // Custom-managed agents must retain their hand-authored tool set as well
    // as their prompt. Rebuild tools only when backend overwrite is enabled.
    if (nextAllowPromptOverwrite) {
      const strapiPublicBase = process.env.STRAPI_PUBLIC_URL ?? 'http://localhost:1337';
      const serverTools = buildSheAnswersServerTools(strapiPublicBase, restaurant.slug, {
        allowBookings: nextAllowBookings,
        allowOrders: nextAllowOrders,
      });
      const elTools = toElevenLabsWebhookTools(serverTools);
      await el.updateAgentTools(restaurant.elevenlabsAgentId, elTools);
    }

    // Settings may change the greeting and voice, but never the existing
    // ElevenLabs system prompt.
    await el.updateAgentConfig(restaurant.elevenlabsAgentId, { firstMessage, voiceId });

    if (mood !== undefined || allowBookings !== undefined || allowOrders !== undefined || allowPromptOverwrite !== undefined) {
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: {
          ...(mood !== undefined ? { sheAnswersMood: mood } : {}),
          ...(allowBookings !== undefined ? { sheAnswersAllowBookings: allowBookings } : {}),
          ...(allowOrders !== undefined ? { sheAnswersAllowOrders: allowOrders } : {}),
          ...(allowPromptOverwrite !== undefined ? { sheAnswersAllowPromptOverwrite: allowPromptOverwrite } : {}),
        },
      });
    }

    return { data: { ok: true } };
  },

  // GET /api/she-answers/signed-url
  async signedUrl(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    // Enforce test call cap for free plan
    const plan: Plan = (restaurant as any).plan ?? 'free';
    const limits = PLAN_LIMITS[plan];
    const testCallsUsed: number = (restaurant as any).sheAnswersTestCallsUsed ?? 0;

    if (limits.sheAnswersTestCalls !== Infinity && testCallsUsed >= limits.sheAnswersTestCalls) {
      return ctx.forbidden(
        `Test call limit reached (${limits.sheAnswersTestCalls}). Upgrade your plan for more calls.`,
      );
    }

    const signed_url = await el.getConversationSignedUrl(restaurant.elevenlabsAgentId);

    // Increment counter for finite plans
    if (limits.sheAnswersTestCalls !== Infinity) {
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: { sheAnswersTestCallsUsed: testCallsUsed + 1 },
      });
    }

    return { data: { signed_url } };
  },

  // POST /api/she-answers/sunmi-diagnostics/events
  async recordSunmiDiagnostic(ctx: any) {
    const strapiInstance = strapi as any;
    const body = (ctx.request.body ?? {}) as Record<string, any>;
    const eventType = typeof body.eventType === 'string' && body.eventType.trim()
      ? body.eventType.trim()
      : null;
    if (!eventType) return ctx.badRequest('eventType is required');
    const requestedRestaurantDocumentId = typeof body.restaurantDocumentId === 'string'
      ? body.restaurantDocumentId.trim()
      : '';

    let restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (requestedRestaurantDocumentId && restaurant?.documentId !== requestedRestaurantDocumentId) {
      if (!await assertPlatformAdmin(ctx)) return;
      const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
        filters: { documentId: { $eq: requestedRestaurantDocumentId } },
        fields: ['documentId', 'name', 'slug'],
        pagination: { pageSize: 1 },
      });
      restaurant = restaurants?.[0] ?? null;
    }
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const entry = recordSunmiDiagnosticEvent({
      eventType,
      ok: typeof body.ok === 'boolean' ? body.ok : null,
      restaurant,
      deviceId: typeof body.deviceId === 'string' ? body.deviceId : null,
      deviceName: typeof body.deviceName === 'string' ? body.deviceName : null,
      platform: typeof body.platform === 'string' ? body.platform : null,
      appVersion: typeof body.appVersion === 'string' ? body.appVersion : null,
      pushTokenDocumentId: typeof body.pushTokenDocumentId === 'string' ? body.pushTokenDocumentId : null,
      orderDocumentId: typeof body.orderDocumentId === 'string' ? body.orderDocumentId : null,
      ipAddress: getRequestIp(ctx),
      userAgent: ctx.get?.('user-agent') ?? null,
      message: typeof body.message === 'string' ? body.message : null,
      details: body.details ?? null,
    });

    return { data: { id: entry.id } };
  },

  // POST /api/public/sunmi-delivery-ack  (auth: false)
  async recordSunmiDeliveryAck(ctx: any) {
    const body = (ctx.request.body ?? {}) as Record<string, any>;
    const deliveryId = typeof body.deliveryId === 'string' ? body.deliveryId : '';
    const deliverySecret = typeof body.deliverySecret === 'string' ? body.deliverySecret : '';
    const orderDocumentId = typeof body.orderDocumentId === 'string' ? body.orderDocumentId : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId : null;

    if (!deliveryId || !deliverySecret || !orderDocumentId) {
      return ctx.badRequest('deliveryId, deliverySecret and orderDocumentId are required');
    }

    if (!verifySunmiDeliverySecret({ deliveryId, deliverySecret, orderDocumentId, deviceId })) {
      return ctx.forbidden('Invalid delivery acknowledgement.');
    }

    const entry = recordSunmiDiagnosticEvent({
      eventType: 'client_native_alarm_ack',
      ok: true,
      restaurant: null,
      deviceId,
      orderDocumentId,
      ipAddress: getRequestIp(ctx),
      userAgent: ctx.get?.('user-agent') ?? null,
      message: 'Native Sunmi alarm service acknowledged order delivery.',
      details: {
        deliveryId,
        source: typeof body.source === 'string' ? body.source : null,
      },
    });

    return { data: { id: entry.id } };
  },

  // GET /api/she-answers/available-number
  async availableNumber(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    return { data: { phoneNumber: null } };
  },

  // ── Platform Admin ────────────────────────────────────────────

  // GET /api/she-answers/admin/agents
  async adminListAgents(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const agents = await el.listAgents();
    return { data: agents };
  },

  // GET /api/she-answers/admin/agents/:agentId
  async adminGetAgent(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const agent = await el.getAgent(agentId);
    return { data: agent };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/prompt
  async adminUpdatePrompt(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { prompt } = ctx.request.body as any;
    if (!prompt) return ctx.badRequest('prompt is required');
    await el.updateAgentSystemPrompt(agentId, prompt);
    return { data: { message: 'Prompt updated.' } };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/tools
  async adminUpdateTools(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { tools } = ctx.request.body as any;
    if (!Array.isArray(tools)) return ctx.badRequest('tools must be an array');
    await el.updateAgentTools(agentId, tools);
    return { data: { message: 'Tools updated.' } };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/knowledge-base
  async adminUpdateKnowledgeBase(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { knowledgeBase } = ctx.request.body as any;
    if (!Array.isArray(knowledgeBase)) return ctx.badRequest('knowledgeBase must be an array');
    await el.updateAgentKnowledgeBase(agentId, knowledgeBase);
    return { data: { message: 'Knowledge base updated.' } };
  },

  // GET /api/she-answers/admin/phone-numbers
  async adminListPhoneNumbers(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const numbers = await listTwilioOwnedPhoneNumbersForAdmin();
    return { data: numbers };
  },

  // PATCH /api/she-answers/admin/phone-numbers/:phoneNumberId
  async adminAssignPhone(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { phoneNumberId } = ctx.params;
    const { agentId } = ctx.request.body as any;
    if (agentId) {
      await withPhoneNumberProvisionLock(async () => {
        const elevenlabsPhoneNumberId = await ensureElevenLabsPhoneNumberId(phoneNumberId);
        await el.assignPhoneNumber(elevenlabsPhoneNumberId, agentId);
      });
    } else {
      await el.unassignPhoneNumber(phoneNumberId);
    }
    return { data: { message: 'Phone number updated.' } };
  },

  // GET /api/she-answers/voice-preview/:voiceId
  async previewVoice(ctx: any) {
    const { voiceId } = ctx.params;
    const text =
      "Hello! Thank you for calling. How can I help you with your reservation today?";
    const audioBuffer = await el.previewVoice(voiceId, text);
    return { data: { audio: audioBuffer.toString('base64') } };
  },

  // POST /api/public/she-answers-pre-call  (auth: false)
  // Called by ElevenLabs at the start of every inbound phone call.
  // Returns a fresh system prompt with today's date injected.
  async preCallHook(ctx: any) {
    const strapiInstance = strapi as any;
    const { agent_id } = ctx.request.body as { agent_id?: string };
    if (!agent_id) {
      ctx.body = {};
      return;
    }

    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { elevenlabsAgentId: { $eq: agent_id } },
        fields: [
          'documentId',
          'name',
          'slug',
          'phone',
          'languageCode',
          'sheAnswersMood',
          'sheAnswersAllowBookings',
          'sheAnswersAllowOrders',
          'sheAnswersAllowPromptOverwrite',
          'timezoneId',
        ],
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      ctx.body = {};
      return;
    }

    if (restaurant.sheAnswersAllowPromptOverwrite === false) {
      ctx.body = {};
      return;
    }

    const tz = restaurant.timezoneId ?? 'UTC';
    const now = new Date();
    const currentDate = now.toLocaleDateString('en-GB', {
      timeZone: tz,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const currentTime = now.toLocaleTimeString('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
    });

    const freshPrompt = buildAgentSystemPrompt({
      name: restaurant.name,
      slug: restaurant.slug,
      phone: restaurant.phone,
      languageCode: restaurant.languageCode,
      mood: restaurant.sheAnswersMood ?? 'professional',
      timezoneId: tz,
      currentDate,
      currentTime,
      allowBookings: restaurant.sheAnswersAllowBookings === true,
      allowOrders: restaurant.sheAnswersAllowOrders === true,
      promptTemplate: loadGlobalConfig().promptTemplate,
    });

    ctx.body = {
      conversation_config_override: {
        agent: {
          prompt: { prompt: freshPrompt },
        },
      },
    };
  },

  // GET /api/she-answers/admin/restaurant-agents
  async adminListRestaurantAgents(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      fields: [
        'documentId', 'name', 'slug', 'email', 'phone', 'currency', 'languageCode',
        'timezoneId', 'elevenlabsAgentId', 'featureSheAnswers', 'featureCustomerPage',
        'featurePOS', 'posMode', 'acceptAsapOrders', 'asapAvailabilityMode',
        'onlinePaymentsEnabled', 'onlinePaymentsOptional', 'onlinePaymentProvider',
        'stripeEnvironment', 'revolutEnvironment', 'onboardingCompleted',
      ],
      sort: ['name:asc'],
      limit: 500,
    });
    return {
      data: (restaurants ?? []).map((r: any) => ({
        ...r,
        agentId: r.elevenlabsAgentId ?? null,
      })),
    };
  },

  // PATCH /api/she-answers/admin/restaurants/:restaurantDocumentId
  async adminUpdateRestaurant(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const documentId = String(ctx.params.restaurantDocumentId ?? '').trim();
    if (!documentId) return ctx.badRequest('Restaurant is required');

    const allowed = new Set([
      'name', 'slug', 'email', 'phone', 'currency', 'languageCode', 'timezoneId',
      'featureSheAnswers', 'featureCustomerPage', 'featurePOS', 'posMode',
      'acceptAsapOrders', 'asapAvailabilityMode', 'asapManualUntil',
      'onlinePaymentsEnabled', 'onlinePaymentsOptional', 'onlinePaymentProvider',
      'stripeEnvironment', 'revolutEnvironment', 'onboardingCompleted',
    ]);
    const input = ctx.request.body?.data ?? ctx.request.body ?? {};
    const data = Object.fromEntries(
      Object.entries(input).filter(([key]) => allowed.has(key)),
    );
    if (Object.keys(data).length === 0) return ctx.badRequest('No supported settings provided');

    const updated = await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId,
      data,
      fields: [
        'documentId', 'name', 'slug', 'email', 'phone', 'currency', 'languageCode',
        'timezoneId', 'elevenlabsAgentId', 'featureSheAnswers', 'featureCustomerPage',
        'featurePOS', 'posMode', 'acceptAsapOrders', 'asapAvailabilityMode',
        'onlinePaymentsEnabled', 'onlinePaymentsOptional', 'onlinePaymentProvider',
        'stripeEnvironment', 'revolutEnvironment', 'onboardingCompleted',
      ],
    });
    return { data: { ...updated, agentId: updated?.elevenlabsAgentId ?? null } };
  },

  // POST /api/she-answers/admin/restaurants
  async adminCreateRestaurant(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const input = ctx.request.body?.data ?? ctx.request.body ?? {};
    const name = String(input.name ?? '').trim();
    const slug = String(input.slug ?? '').trim();
    if (!name || !slug) return ctx.badRequest('Name and slug are required');
    const created = await (strapi as any).documents('api::restaurant.restaurant').create({
      data: {
        bookosId: `restaurant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        slug,
        elevenlabsAgentId: String(input.agentId ?? '').trim() || null,
        currency: input.currency ?? 'EUR',
        timezoneId: input.timezoneId ?? 'Europe/Dublin',
        languageCode: input.languageCode ?? 'en',
        onboardingCompleted: false,
        featureSheAnswers: Boolean(input.agentId),
        featureCustomerPage: true,
        featurePOS: true,
      },
    });
    return { data: { ...created, agentId: created?.elevenlabsAgentId ?? null } };
  },

  // POST /api/she-answers/admin/restaurants/:restaurantDocumentId/duplicate
  async adminDuplicateRestaurant(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    const sourceId = String(ctx.params.restaurantDocumentId ?? '').trim();
    const input = ctx.request.body?.data ?? ctx.request.body ?? {};
    const name = String(input.name ?? '').trim();
    const slug = String(input.slug ?? '').trim();
    const agentId = String(input.agentId ?? '').trim();
    if (!name || !slug || !agentId) return ctx.badRequest('Name, slug and agent id are required');

    const source = await strapiInstance.documents('api::restaurant.restaurant').findOne({
      documentId: sourceId,
      populate: { address: true, ticketLogo: true },
    });
    if (!source) return ctx.notFound('Restaurant not found');

    const omit = new Set([
      'id', 'documentId', 'createdAt', 'updatedAt', 'publishedAt', 'locale', 'localizations',
      'bookosId', 'name', 'slug', 'user', 'apiKeys', 'areas', 'openingHours', 'customers',
      'customFields', 'bookings', 'customerOrders', 'pwaInstalls', 'guestFeedbacks',
      'bookingPageConfig', 'menuCategories', 'dietaryTags', 'coupons', 'posOrders', 'cashSessions',
      'elevenlabsAgentId', 'elevenlabsPhoneNumberId', 'sheAnswersPhoneNumber',
      'elevenlabsKnowledgeBaseId', 'stripeTestAccountId', 'stripeLiveAccountId',
      'revolutProductionApiKey', 'revolutProductionPublicKey', 'receiverDaySessions',
      'stripeTestAccountCountry', 'stripeTestChargesEnabled', 'stripeTestPayoutsEnabled',
      'stripeTestDetailsSubmitted', 'stripeTestVerificationRequired', 'stripeLiveAccountCountry',
      'stripeLiveChargesEnabled', 'stripeLivePayoutsEnabled', 'stripeLiveDetailsSubmitted',
      'stripeLiveVerificationRequired',
    ]);
    const restaurantData = Object.fromEntries(Object.entries(source).filter(([key]) => !omit.has(key)));
    const created = await strapiInstance.documents('api::restaurant.restaurant').create({
      data: {
        ...restaurantData,
        address: source.address ? clonePlainComponent(source.address) : null,
        ticketLogo: source.ticketLogo?.id ?? null,
        bookosId: `restaurant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        slug,
        elevenlabsAgentId: agentId,
        elevenlabsPhoneNumberId: null,
        sheAnswersPhoneNumber: null,
        elevenlabsKnowledgeBaseId: null,
      },
    });

    function clonePlainComponent(value: any) {
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).filter(([key]) => !['id', 'documentId', 'createdAt', 'updatedAt'].includes(key)));
    }
    const cloneFields = (record: any, excluded: string[] = []) => {
      const blocked = new Set(['id', 'documentId', 'createdAt', 'updatedAt', 'publishedAt', 'locale', 'localizations', 'bookosId', ...excluded]);
      return Object.fromEntries(Object.entries(record).filter(([key, value]) => !blocked.has(key) && (value === null || ['string', 'number', 'boolean'].includes(typeof value) || Array.isArray(value) || (typeof value === 'object' && !('documentId' in (value as any))))));
    };
    const uniqueId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const categories = await strapiInstance.documents('api::menu-category.menu-category').findMany({ filters: { restaurant: { documentId: sourceId } } });
    const categoryMap = new Map<string, string>();
    for (const category of categories ?? []) {
      const copy = await strapiInstance.documents('api::menu-category.menu-category').create({ data: { ...cloneFields(category, ['restaurant', 'items']), bookosId: uniqueId('mcat'), restaurant: created.documentId } });
      categoryMap.set(category.documentId, copy.documentId);
    }
    const items = await strapiInstance.documents('api::menu-item.menu-item').findMany({ filters: { restaurant: { documentId: sourceId } }, populate: { category: true, variants: true, modifiers: true } });
    for (const item of items ?? []) {
      const copy = await strapiInstance.documents('api::menu-item.menu-item').create({ data: { ...cloneFields(item, ['restaurant', 'category', 'variants', 'modifiers', 'dietaryTags']), bookosId: uniqueId('mitem'), restaurant: created.documentId, category: item.category?.documentId ? categoryMap.get(item.category.documentId) : null } });
      for (const variant of item.variants ?? []) await strapiInstance.documents('api::menu-item-variant.menu-item-variant').create({ data: { ...cloneFields(variant, ['menuItem']), bookosId: uniqueId('mvar'), menuItem: copy.documentId } });
      for (const modifier of item.modifiers ?? []) await strapiInstance.documents('api::menu-modifier.menu-modifier').create({ data: { ...cloneFields(modifier, ['menuItem']), bookosId: uniqueId('mmod'), menuItem: copy.documentId } });
    }
    const hours = await strapiInstance.documents('api::opening-hour.opening-hour').findMany({ filters: { restaurant: { documentId: sourceId } } });
    for (const hour of hours ?? []) await strapiInstance.documents('api::opening-hour.opening-hour').create({ data: { ...cloneFields(hour, ['restaurant', 'area', 'bookings', 'customerOrders', 'customFields']), bookosId: uniqueId('oh'), restaurant: created.documentId } });
    const pageConfigs = await strapiInstance.documents('api::booking-page-config.booking-page-config').findMany({ filters: { restaurant: { documentId: sourceId } }, populate: { logo: true, coverImage: true } });
    for (const config of pageConfigs ?? []) await strapiInstance.documents('api::booking-page-config.booking-page-config').create({ data: { ...cloneFields(config, ['restaurant', 'logo', 'coverImage']), bookosId: uniqueId('bpc'), restaurant: created.documentId, logo: config.logo?.id ?? null, coverImage: config.coverImage?.id ?? null } });

    return { data: { ...created, agentId } };
  },

  // POST /api/she-answers/admin/sync-all
  async adminSyncAllAgents(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.db.query('api::restaurant.restaurant').findMany({
      where: { elevenlabsAgentId: { $notNull: true } },
      select: ['id', 'documentId', 'name', 'slug', 'elevenlabsAgentId'],
      orderBy: { name: 'asc' },
      limit: 500,
    });

    const results = [];
    for (const restaurant of restaurants ?? []) {
      try {
        await triggerSheAnswersSync(strapiInstance, restaurant.id);
        results.push({
          status: 'synced',
          documentId: restaurant.documentId,
          name: restaurant.name ?? null,
          slug: restaurant.slug ?? null,
          agentId: restaurant.elevenlabsAgentId ?? null,
        });
      } catch (err: any) {
        const message = err?.message ?? String(err);
        strapi.log.error(`[SheAnswers Admin Sync All] ${restaurant.slug ?? restaurant.documentId} failed: ${message}`);
        results.push({
          status: 'failed',
          documentId: restaurant.documentId,
          name: restaurant.name ?? null,
          slug: restaurant.slug ?? null,
          agentId: restaurant.elevenlabsAgentId ?? null,
          error: message,
        });
      }
    }

    const failed = results.filter((result) => result.status === 'failed').length;
    return {
      data: {
        total: results.length,
        synced: results.length - failed,
        failed,
        results,
      },
    };
  },

  // GET /api/she-answers/admin/agents/:agentId/signed-url
  async adminGetAgentSignedUrl(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const url = await el.getConversationSignedUrl(agentId);
    return { data: { url } };
  },

  // GET /api/she-answers/admin/agents/:agentId/debug-logs
  async adminListAgentDebugLogs(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    return { data: listSheAnswersDebugLogs(agentId) };
  },

  // DELETE /api/she-answers/admin/agents/:agentId/debug-logs
  async adminClearAgentDebugLogs(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    clearSheAnswersDebugLogs(agentId);
    return { data: { ok: true } };
  },

  // GET /api/she-answers/admin/sunmi-diagnostics
  async adminListSunmiDiagnostics(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { restaurantDocumentId, orderDocumentId, deviceId, limit } = ctx.query as Record<string, string | undefined>;
    return {
      data: listSunmiDiagnosticLogs({
        restaurantDocumentId,
        orderDocumentId,
        deviceId,
        limit: limit ? Number(limit) : undefined,
      }),
    };
  },

  // GET /api/she-answers/admin/order-monitor
  async adminOrderMonitor(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    const {
      restaurantDocumentId,
      limit,
    } = ctx.query as Record<string, string | undefined>;
    const pageSize = Math.min(Math.max(Number(limit ?? 80), 1), 200);

    const filters: Record<string, any> = {};
    if (restaurantDocumentId) {
      filters.restaurant = { documentId: { $eq: restaurantDocumentId } };
    }

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      fields: ['documentId', 'name', 'slug', 'phone'],
      sort: ['name:asc'],
      pagination: { pageSize: 500 },
    });

    const orderFields = [
      'documentId',
      'bookosId',
      'status',
      'source',
      'fulfillmentMethod',
      'asap',
      'date',
      'time',
      'seenByRestaurant',
      'createdAt',
      'updatedAt',
    ];
    const orderPopulate = {
      restaurant: { fields: ['documentId', 'name', 'slug'] },
      guest: true,
      preOrderItems: { populate: { menuItem: { fields: ['name', 'soldByWeight'] } } },
    };

    const orders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
      filters,
      fields: orderFields,
      populate: orderPopulate,
      sort: ['createdAt:desc'],
      pagination: { pageSize },
    });

    const activeOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
      filters: { status: { $in: ACTIVE_ORDER_STATUSES } },
      fields: orderFields,
      populate: orderPopulate,
      sort: ['createdAt:desc'],
      pagination: { pageSize: 500 },
    });

    const diagnostics = listSunmiDiagnosticLogs({ limit: 1000 });
    const diagnosticsByOrder = diagnostics.reduce((map, entry) => {
      if (!entry.orderDocumentId) return map;
      const bucket = map.get(entry.orderDocumentId) ?? [];
      bucket.push(entry);
      map.set(entry.orderDocumentId, bucket);
      return map;
    }, new Map<string, SunmiDiagnosticLogEntry[]>());
    const nowMs = Date.now();

    const rows = (orders ?? []).map((order: any) => {
      const events = diagnosticsByOrder.get(order.documentId) ?? [];
      const summary = summarizeOrderDelivery(order, events, nowMs);
      const itemCount = (order.preOrderItems ?? []).reduce(
        (sum: number, item: any) => sum + (Number(item.quantity) || 1),
        0,
      );
      return {
        orderDocumentId: order.documentId,
        bookosId: order.bookosId ?? null,
        restaurant: order.restaurant
          ? {
              documentId: order.restaurant.documentId ?? null,
              name: order.restaurant.name ?? null,
              slug: order.restaurant.slug ?? null,
            }
          : null,
        guest: {
          name: order.guest?.name ?? null,
          phone: order.guest?.phone ?? null,
          email: order.guest?.email ?? null,
        },
        source: order.source ?? null,
        fulfillmentMethod: order.fulfillmentMethod ?? null,
        asap: order.asap === true,
        status: order.status ?? null,
        date: order.date ?? null,
        time: order.time ?? null,
        seenByRestaurant: order.seenByRestaurant === true,
        itemCount,
        items: (order.preOrderItems ?? []).map((item: any) => ({
          name: item.menuItem?.name ?? 'Item',
          quantity: item.quantity ?? 1,
          ...(item.weightGrams != null ? { weightGrams: item.weightGrams } : {}),
          ...(item.weightGrams != null ? { weightIsEstimate: true } : {}),
        })),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        severity: summary.severity,
        reason: summary.reason,
        ageMinutes: summary.ageMinutes,
        stages: summary.stages,
        events,
      };
    });

    return {
      data: {
        generatedAt: new Date().toISOString(),
        counts: {
          total: rows.length,
          healthy: rows.filter((row: any) => row.severity === 'healthy').length,
          warning: rows.filter((row: any) => row.severity === 'warning').length,
          critical: rows.filter((row: any) => row.severity === 'critical').length,
        },
        restaurants: summarizeRestaurantOrders({
          restaurants,
          orders: activeOrders ?? [],
          diagnosticsByOrder,
          nowMs,
        }),
        rows,
      },
    };
  },

  // DELETE /api/she-answers/admin/sunmi-diagnostics
  async adminClearSunmiDiagnostics(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    clearSunmiDiagnosticLogs();
    return { data: { ok: true } };
  },

  // GET /api/she-answers/admin/twilio-sms-diagnostics
  async adminListTwilioSmsDiagnostics(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { restaurantDocumentId, orderDocumentId, recipient, limit } = ctx.query as Record<string, string | undefined>;
    return {
      data: listTwilioSmsDiagnosticLogs({
        restaurantDocumentId,
        orderDocumentId,
        recipient,
        limit: limit ? Number(limit) : undefined,
      }),
    };
  },

  // DELETE /api/she-answers/admin/twilio-sms-diagnostics
  async adminClearTwilioSmsDiagnostics(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    clearTwilioSmsDiagnosticLogs();
    return { data: { ok: true } };
  },

  // GET /api/she-answers/admin/ready-time-messaging
  async adminGetReadyTimeMessaging(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    let restaurants: any[];
    try {
      restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
        fields: [
          'documentId',
          'name',
          'slug',
          'readyTimeSmsEnabled',
          'notificationChannel',
          'readyTimeSmsFromNumber',
          'readyTimeWhatsappFromNumbers',
          'readyTimeMessageTemplate',
        ],
        sort: ['name:asc'],
        pagination: { pageSize: 500 },
      });
    } catch (err: any) {
      const message = err?.message ?? String(err);
      if (!message.includes('ready_time_')) throw err;

      restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
        fields: ['documentId', 'name', 'slug'],
        sort: ['name:asc'],
        pagination: { pageSize: 500 },
      });
    }

    const twilioNumbers = await listTwilioOwnedMessagingNumbersForAdmin();

    return {
      data: {
        defaultTemplate: DEFAULT_READY_TIME_MESSAGE_TEMPLATE,
        twilioNumbers,
        restaurants: (restaurants ?? []).map((restaurant: any) => ({
          documentId: restaurant.documentId,
          name: restaurant.name,
          slug: restaurant.slug,
          readyTimeSmsEnabled: restaurant.readyTimeSmsEnabled !== false,
          notificationChannel: restaurant.notificationChannel ?? 'sms',
          readyTimeSmsFromNumber: restaurant.readyTimeSmsFromNumber ?? '',
          readyTimeWhatsappFromNumbers: Array.isArray(restaurant.readyTimeWhatsappFromNumbers)
            ? restaurant.readyTimeWhatsappFromNumbers
            : [],
          readyTimeMessageTemplate: restaurant.readyTimeMessageTemplate ?? '',
        })),
      },
    };
  },

  // PATCH /api/she-answers/admin/restaurants/:restaurantDocumentId/ready-time-messaging
  async adminUpdateReadyTimeMessaging(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { restaurantDocumentId } = ctx.params;
    const body = (ctx.request.body ?? {}) as Record<string, unknown>;

    const data: Record<string, unknown> = {};
    if (body.readyTimeSmsEnabled !== undefined) {
      data.readyTimeSmsEnabled = body.readyTimeSmsEnabled !== false;
    }
    if (body.notificationChannel === 'whatsapp' || body.notificationChannel === 'sms') {
      data.notificationChannel = body.notificationChannel;
    }
    if (body.readyTimeSmsFromNumber !== undefined) {
      const validationMessage = smsSenderValidationMessage(body.readyTimeSmsFromNumber);
      if (validationMessage) return ctx.badRequest(validationMessage);
      data.readyTimeSmsFromNumber = normalizeSmsSender(body.readyTimeSmsFromNumber) || null;
    }
    if (body.readyTimeWhatsappFromNumbers !== undefined) {
      data.readyTimeWhatsappFromNumbers = normalizeWhatsappSenderList(body.readyTimeWhatsappFromNumbers);
    }
    if (body.readyTimeMessageTemplate !== undefined) {
      data.readyTimeMessageTemplate = typeof body.readyTimeMessageTemplate === 'string'
        ? body.readyTimeMessageTemplate.trim()
        : '';
    }

    const updated = await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId: restaurantDocumentId,
      data,
    });

    return {
      data: {
        documentId: updated.documentId,
        name: updated.name,
        slug: updated.slug,
        readyTimeSmsEnabled: updated.readyTimeSmsEnabled !== false,
        notificationChannel: updated.notificationChannel ?? 'sms',
        readyTimeSmsFromNumber: updated.readyTimeSmsFromNumber ?? '',
        readyTimeWhatsappFromNumbers: Array.isArray(updated.readyTimeWhatsappFromNumbers)
          ? updated.readyTimeWhatsappFromNumbers
          : [],
        readyTimeMessageTemplate: updated.readyTimeMessageTemplate ?? '',
      },
    };
  },

  // POST /api/she-answers/admin/restaurants/:restaurantDocumentId/ready-time-sms-test
  async adminSendReadyTimeSmsTest(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { restaurantDocumentId } = ctx.params;
    const body = (ctx.request.body ?? {}) as Record<string, unknown>;
    const to = normalizeAdminPhoneNumber(body.to);
    if (!to) return ctx.badRequest('to is required');

    let restaurant: any;
    try {
      restaurant = await (strapi as any).documents('api::restaurant.restaurant').findOne({
        documentId: restaurantDocumentId,
        fields: [
          'documentId',
          'name',
          'slug',
          'phone',
          'readyTimeSmsFromNumber',
          'readyTimeMessageTemplate',
        ],
      });
    } catch (err: any) {
      const message = err?.message ?? String(err);
      if (!message.includes('ready_time_')) throw err;

      restaurant = await (strapi as any).documents('api::restaurant.restaurant').findOne({
        documentId: restaurantDocumentId,
        fields: ['documentId', 'name', 'slug', 'phone'],
      });
    }
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const result = await sendReadyTimeSmsTest({
      restaurant,
      to,
      estimatedReadyMinutes: Number(body.estimatedReadyMinutes ?? 20),
      fulfillmentMethod: typeof body.fulfillmentMethod === 'string' ? body.fulfillmentMethod : 'pickup',
    });

    return {
      data: {
        sid: (result as any)?.sid ?? null,
        status: (result as any)?.status ?? null,
        to: (result as any)?.to ?? to,
        from: (result as any)?.from ?? null,
      },
    };
  },

  // GET /api/she-answers/admin/global-config
  async adminGetGlobalConfig(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    return { data: loadGlobalConfig() };
  },

  async whatsappStatus(ctx: any) {
    const body = ctx.request.body ?? {};
    const sid = typeof body.MessageSid === 'string' ? body.MessageSid : '';
    const status = typeof body.MessageStatus === 'string' ? body.MessageStatus : '';
    if (sid && status) await handleWhatsappStatus(sid, status);
    ctx.body = { ok: true };
  },

  // PATCH /api/she-answers/admin/global-config
  async adminUpdateGlobalConfig(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { promptTemplate, tools } = ctx.request.body as any;
    const current = loadGlobalConfig();
    const updated = {
      promptTemplate: promptTemplate !== undefined ? promptTemplate : current.promptTemplate,
      tools: tools !== undefined ? tools : current.tools,
    };
    saveGlobalConfig(updated);
    return { data: updated };
  },
};
