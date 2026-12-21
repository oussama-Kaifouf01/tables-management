import fs from 'fs';
import path from 'path';
import { sendSms, sendWhatsapp } from './twilio';

export const DEFAULT_READY_TIME_MESSAGE_TEMPLATE =
  'Your order from {restaurant_name} has been accepted. It will be ready for {fulfillment_method} {ready_time_phrase}.';

const ITALIAN_READY_TIME_MESSAGE_TEMPLATE =
  'Il tuo ordine da {restaurant_name} è stato accettato. Pronto {ready_time_phrase}.{restaurant_phone_suffix}';

const ITALIAN_RESTAURANT_SENDER_IDS: Record<string, string> = {
  'da-sando': 'Da Sando',
  lamalfitana: 'Amalfitana',
  'da-ciro': 'Da Ciro',
  'la-bella-napoli': 'BellaNapoli',
};

type SmsLanguage = 'en' | 'it';

function getSmsLanguage(restaurantSlug: unknown): SmsLanguage {
  const slug = String(restaurantSlug ?? '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ITALIAN_RESTAURANT_SENDER_IDS, slug) ? 'it' : 'en';
}

export interface TwilioSmsDiagnosticLogEntry {
  id: string;
  timestamp: string;
  eventType: string;
  ok: boolean | null;
  restaurantDocumentId: string | null;
  restaurantName: string | null;
  restaurantSlug: string | null;
  orderDocumentId: string | null;
  source: string | null;
  originChannel: string | null;
  fulfillmentMethod: string | null;
  recipient: string | null;
  from: string | null;
  messageSid: string | null;
  message: string | null;
  body: string | null;
  details: unknown;
}

interface RecordTwilioSmsDiagnosticArgs {
  eventType: string;
  ok?: boolean | null;
  restaurant?: {
    documentId?: string | null;
    name?: string | null;
    slug?: string | null;
  } | null;
  orderDocumentId?: string | null;
  source?: string | null;
  originChannel?: string | null;
  fulfillmentMethod?: string | null;
  recipient?: string | null;
  from?: string | null;
  messageSid?: string | null;
  message?: string | null;
  body?: string | null;
  details?: unknown;
}

const LOG_PATH = path.join(__dirname, '../../config/twilioSmsDiagnosticsLog.json');
const MAX_LOGS = 1000;
const SMS_CONFIRMATION_SENT_AT_KEY = 'smsOrderConfirmationSentAt';
const SMS_CONFIRMATION_MESSAGE_SID_KEY = 'smsOrderConfirmationMessageSid';
const WHATSAPP_CONFIRMATION_MESSAGE_SID_KEY = 'whatsappOrderConfirmationMessageSid';
const WHATSAPP_FROM = process.env.TWILIO_WHATSAPP_FROM_NUMBER || '+353894532914';
const WHATSAPP_CONTENT_SID = process.env.TWILIO_WHATSAPP_CONTENT_SID || 'HXabf7b431afc555b0abbdfd3fd31359ff';
const PROFESSORE_WHATSAPP_CONTENT_SID = 'HX153b2103414e009bd2ece8cf46570869';
const PROFESSORE_MENU_LINK = 'https://www.sheanswers.com/restaurants/pizzeria-o-professore';

function whatsappTemplateForRestaurant(restaurant: any): { contentSid: string; menuLink?: string } {
  const slug = String(restaurant?.slug ?? '').trim().toLowerCase();
  return slug.includes('professore')
    ? { contentSid: PROFESSORE_WHATSAPP_CONTENT_SID, menuLink: PROFESSORE_MENU_LINK }
    : { contentSid: WHATSAPP_CONTENT_SID };
}

function whatsappSender(restaurant: any): string {
  const configured = Array.isArray(restaurant?.readyTimeWhatsappFromNumbers) ? restaurant.readyTimeWhatsappFromNumbers[0] : '';
  return String(configured || WHATSAPP_FROM).trim();
}

let cache: TwilioSmsDiagnosticLogEntry[] | null = null;

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneJsonSafe(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

function readLogs(): TwilioSmsDiagnosticLogEntry[] {
  if (cache) return cache;

  try {
    const raw = fs.readFileSync(LOG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    cache = Array.isArray(parsed) ? (parsed as TwilioSmsDiagnosticLogEntry[]) : [];
  } catch {
    cache = [];
  }

  return cache;
}

function writeLogs(logs: TwilioSmsDiagnosticLogEntry[]): void {
  cache = logs.slice(0, MAX_LOGS);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.writeFileSync(LOG_PATH, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // Diagnostics must never break order approval.
  }
}

export function recordTwilioSmsDiagnosticEvent(args: RecordTwilioSmsDiagnosticArgs): TwilioSmsDiagnosticLogEntry {
  const entry: TwilioSmsDiagnosticLogEntry = {
    id: makeId(),
    timestamp: new Date().toISOString(),
    eventType: args.eventType,
    ok: args.ok ?? null,
    restaurantDocumentId: args.restaurant?.documentId ?? null,
    restaurantName: args.restaurant?.name ?? null,
    restaurantSlug: args.restaurant?.slug ?? null,
    orderDocumentId: args.orderDocumentId ?? null,
    source: args.source ?? null,
    originChannel: args.originChannel ?? null,
    fulfillmentMethod: args.fulfillmentMethod ?? null,
    recipient: args.recipient ?? null,
    from: args.from ?? null,
    messageSid: args.messageSid ?? null,
    message: args.message ?? null,
    body: args.body ?? null,
    details: cloneJsonSafe(args.details),
  };

  const logs = readLogs();
  writeLogs([entry, ...logs]);
  return entry;
}

export function listTwilioSmsDiagnosticLogs(filters: {
  restaurantDocumentId?: string;
  orderDocumentId?: string;
  recipient?: string;
  limit?: number;
} = {}): TwilioSmsDiagnosticLogEntry[] {
  const limit = Math.min(Math.max(Number(filters.limit ?? 300), 1), MAX_LOGS);
  const recipientFilter = filters.recipient?.trim().toLowerCase();
  return readLogs()
    .filter((entry) => !filters.restaurantDocumentId || entry.restaurantDocumentId === filters.restaurantDocumentId)
    .filter((entry) => !filters.orderDocumentId || entry.orderDocumentId === filters.orderDocumentId)
    .filter((entry) => !recipientFilter || (entry.recipient ?? '').toLowerCase().includes(recipientFilter))
    .slice(0, limit);
}

export function findTwilioMessageLog(messageSid: string): TwilioSmsDiagnosticLogEntry | null {
  return readLogs().find((entry) => entry.messageSid === messageSid) ?? null;
}

export async function handleWhatsappStatus(messageSid: string, status: string): Promise<void> {
  const log = findTwilioMessageLog(messageSid);
  if (!log) return;
  recordTwilioSmsDiagnosticEvent({ eventType: `whatsapp_${status}`, ok: !['failed', 'undelivered'].includes(status), restaurant: { documentId: log.restaurantDocumentId, name: log.restaurantName, slug: log.restaurantSlug }, orderDocumentId: log.orderDocumentId, recipient: log.recipient, from: log.from, messageSid, body: log.body, message: `WhatsApp status callback: ${status}` });
  if (!['failed', 'undelivered'].includes(status) || !log.recipient || !log.body) return;
  const to = normalizeE164(log.recipient);
  if (!to) return;
  try {
    const result = await sendSms({ to, body: log.body });
    recordTwilioSmsDiagnosticEvent({ eventType: 'sms_fallback_sent', ok: true, restaurant: { documentId: log.restaurantDocumentId, name: log.restaurantName, slug: log.restaurantSlug }, orderDocumentId: log.orderDocumentId, recipient: to, body: log.body, messageSid: result?.sid ?? null, message: `SMS fallback sent after WhatsApp ${status}.` });
  } catch (err: any) {
    recordTwilioSmsDiagnosticEvent({ eventType: 'sms_fallback_failed', ok: false, restaurant: { documentId: log.restaurantDocumentId, name: log.restaurantName, slug: log.restaurantSlug }, orderDocumentId: log.orderDocumentId, recipient: to, body: log.body, message: err?.message ?? String(err) });
  }
}

export function clearTwilioSmsDiagnosticLogs(): void {
  writeLogs([]);
}

function getMetadata(order: any): Record<string, unknown> {
  return order?.metadata && typeof order.metadata === 'object' && !Array.isArray(order.metadata)
    ? order.metadata
    : {};
}

function getOriginChannel(order: any): string | null {
  const metadata = getMetadata(order);
  return typeof metadata.originChannel === 'string' && metadata.originChannel.trim()
    ? metadata.originChannel.trim()
    : order?.source ?? null;
}

function normalizeSmsRecipient(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeE164(value: unknown): string {
  const raw = normalizeSmsRecipient(value).replace(/[\s().-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : '';
}

function notificationChannel(restaurant: any): 'whatsapp' | 'sms' {
  const slug = String(restaurant?.slug ?? '').trim().toLowerCase();
  if (restaurant?.notificationChannel === 'whatsapp') return 'whatsapp';
  return slug === 'altro-che-impasto' || slug.includes('professore') ? 'whatsapp' : 'sms';
}

function oneLineItems(order: any): string {
  const items = Array.isArray(order?.preOrderItems) ? order.preOrderItems : [];
  const text = items.map((item: any) => `${Math.max(1, Number(item.quantity ?? 1))}x ${item.menuItem?.name ?? item.name ?? 'Articolo'}`).join(', ')
    .replace(/[\n\t]+/g, ' ').replace(/ {5,}/g, ' ').trim();
  return text.length <= 600 ? (text || 'Ordine') : `${text.slice(0, 580).trimEnd()}…e altri articoli`;
}

function whatsappReadyTime(order: any): string {
  const ready = resolveReadyTime(order);
  if (!ready) return 'ora';
  if (ready.kind === 'relative_minutes') return ready.estimatedReadyMinutes === 0 ? 'ora' : `tra ${ready.estimatedReadyMinutes} minuti`;
  return ready.label.match(/\b(\d{1,2}:\d{2})\b/)?.[1] ?? ready.label;
}

export function resolveReadyTimeSmsSender(restaurant: any, recipient: string): string | null {
  const slug = String(restaurant?.slug ?? '').trim().toLowerCase();
  const normalizedRecipient = recipient.replace(/[^0-9+]/g, '');
  if (normalizedRecipient.startsWith('+39') && ITALIAN_RESTAURANT_SENDER_IDS[slug]) {
    return ITALIAN_RESTAURANT_SENDER_IDS[slug];
  }

  const configured = typeof restaurant?.readyTimeSmsFromNumber === 'string'
    ? restaurant.readyTimeSmsFromNumber.trim()
    : '';
  if (configured) return configured;
  return null;
}

function fulfillmentLabel(value: unknown, language: SmsLanguage = 'en'): string {
  if (language === 'it') return value === 'delivery' ? 'la consegna' : 'il ritiro';
  return value === 'delivery' ? 'delivery' : 'collection';
}

function readyTimeLabel(minutes: number, language: SmsLanguage = 'en'): string {
  if (language === 'it') return minutes === 1 ? '1 minuto' : `${minutes} minuti`;
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

function formatScheduledReadyTime(
  date: unknown,
  time: unknown,
  dateTime: unknown,
  timezoneId: unknown,
  language: SmsLanguage = 'en',
): string | null {
  const locale = language === 'it' ? 'it-IT' : 'en-IE';
  if (typeof date === 'string' && date.trim() && typeof time === 'string' && time.trim()) {
    const dateAtNoon = new Date(`${date.trim()}T12:00:00.000Z`);
    if (Number.isFinite(dateAtNoon.getTime())) {
      const dateLabel = new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dateAtNoon);
      return language === 'it'
        ? `${dateLabel} alle ${time.trim()}`
        : `${dateLabel} at ${time.trim()}`;
    }

    return language === 'it'
      ? `${date.trim()} alle ${time.trim()}`
      : `${date.trim()} at ${time.trim()}`;
  }

  if (typeof dateTime === 'string' && dateTime.trim()) {
    const parsed = new Date(dateTime);
    if (Number.isFinite(parsed.getTime())) {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: typeof timezoneId === 'string' && timezoneId.trim() ? timezoneId.trim() : 'UTC',
      }).format(parsed);
    }
  }

  return null;
}

export function resolveReadyTime(order: any): {
  kind: 'relative_minutes' | 'scheduled_time';
  label: string;
  phrase: string;
  estimatedReadyMinutes: number | null;
} | null {
  const language = getSmsLanguage(order?.restaurant?.slug);
  const asap = typeof order?.asap === 'boolean' ? order.asap : getMetadata(order).asap;
  // Scheduled acceptance uses the confirmed clock time, even if an older terminal
  // also saved a relative preparation estimate.
  if (asap !== false && order?.estimatedReadyMinutes != null) {
    const minutes = Math.max(0, Math.round(Number(order.estimatedReadyMinutes)));
    if (Number.isFinite(minutes)) {
      const label = readyTimeLabel(minutes, language);
      return {
        kind: 'relative_minutes',
        label,
        phrase: language === 'it' ? `tra ${label}` : `in ${label}`,
        estimatedReadyMinutes: minutes,
      };
    }
  }

  const scheduledLabel = formatScheduledReadyTime(
    order?.date,
    order?.time,
    order?.dateTime,
    order?.restaurant?.timezoneId,
    language,
  );
  if (!scheduledLabel) return null;

  return {
    kind: 'scheduled_time',
    label: scheduledLabel,
    phrase: language === 'it' ? scheduledLabel : `on ${scheduledLabel}`,
    estimatedReadyMinutes: null,
  };
}

function renderReadyTimeMessage(args: {
  template?: string | null;
  restaurantSlug?: unknown;
  restaurantName: string;
  restaurantPhone: string;
  customerName: string;
  orderDocumentId: string;
  fulfillmentMethod: string;
  readyTimeLabel: string;
  readyTimePhrase: string;
  estimatedReadyMinutes?: number | null;
}): string {
  const replacements: Record<string, string> = {
    restaurant_name: args.restaurantName,
    restaurant_phone_suffix: args.restaurantPhone.trim()
      ? ` Per informazioni: ${args.restaurantPhone.trim()}.`
      : '',
    customer_name: args.customerName,
    ready_time: args.readyTimeLabel,
    ready_time_phrase: args.readyTimePhrase,
    ready_minutes: args.estimatedReadyMinutes == null ? '' : String(args.estimatedReadyMinutes),
    fulfillment_method: args.fulfillmentMethod,
    order_id: args.orderDocumentId,
  };

  const language = getSmsLanguage(args.restaurantSlug);
  const template = language === 'it'
    ? ITALIAN_READY_TIME_MESSAGE_TEMPLATE
    : args.template?.trim() || DEFAULT_READY_TIME_MESSAGE_TEMPLATE;
  const normalizedTemplate =
    args.estimatedReadyMinutes == null
      ? template.replace(/\bin\s+\{ready_time\}/gi, '{ready_time_phrase}')
      : template;

  return normalizedTemplate
    .replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key) => replacements[key] ?? '');
}

export function buildReadyTimeSmsMessage(order: any): string | null {
  const readyTime = resolveReadyTime(order);
  if (!readyTime) return null;

  const language = getSmsLanguage(order?.restaurant?.slug);
  return renderReadyTimeMessage({
    template: order?.restaurant?.readyTimeMessageTemplate,
    restaurantSlug: order?.restaurant?.slug,
    restaurantName: order?.restaurant?.name ?? 'the restaurant',
    restaurantPhone: order?.restaurant?.phone ?? '',
    customerName: order?.guest?.name ?? 'Guest',
    orderDocumentId: order?.documentId ?? '',
    fulfillmentMethod: fulfillmentLabel(order?.fulfillmentMethod, language),
    readyTimeLabel: readyTime.label,
    readyTimePhrase: readyTime.phrase,
    estimatedReadyMinutes: readyTime.estimatedReadyMinutes,
  });
}

async function markApprovalSmsSent(order: any, messageSid?: string | null) {
  const metadata = getMetadata(order);

  try {
    await (strapi as any).documents(order.__contentTypeUid).update({
      documentId: order.documentId,
      data: {
        metadata: {
          ...metadata,
          [SMS_CONFIRMATION_SENT_AT_KEY]: new Date().toISOString(),
          ...(messageSid ? { [SMS_CONFIRMATION_MESSAGE_SID_KEY]: messageSid } : {}),
        },
      },
    });
  } catch (err: any) {
    strapi.log.error(`[sms] failed to mark order confirmation sent for ${order.documentId}: ${err?.message ?? err}`);
  }
}

async function loadOrder(contentTypeUid: string, orderDocumentId: string) {
  const fields = [
    'documentId',
    'status',
    'source',
    'estimatedReadyMinutes',
    'date',
    'time',
    'dateTime',
    'metadata',
    'sendNotification',
    'asap',
    'subtotal',
    'paymentAmount',
  ];
  if (contentTypeUid === 'api::customer-order.customer-order') {
    fields.push('fulfillmentMethod', 'paymentMethod', 'paymentStatus', 'asap');
  }

  let order: any;
  try {
    order = await (strapi as any).documents(contentTypeUid).findOne({
      documentId: orderDocumentId,
      fields,
      populate: {
        restaurant: {
          fields: [
            'documentId',
            'name',
            'phone',
            'slug',
            'readyTimeSmsEnabled',
            'readyTimeSmsFromNumber',
            'readyTimeMessageTemplate',
            'notificationChannel',
            'readyTimeWhatsappFromNumbers',
            'timezoneId',
          ],
        },
        guest: true,
        preOrderItems: { populate: { menuItem: { fields: ['name'] } } },
      },
    });
  } catch (err: any) {
    const message = err?.message ?? String(err);
    if (!message.includes('ready_time_')) throw err;

    order = await (strapi as any).documents(contentTypeUid).findOne({
      documentId: orderDocumentId,
      fields,
      populate: {
        restaurant: { fields: ['documentId', 'name', 'slug'] },
        guest: true,
      },
    });
  }

  return order ? { ...order, __contentTypeUid: contentTypeUid } : null;
}

function baseLogArgs(order: any) {
  return {
    restaurant: order?.restaurant ?? null,
    orderDocumentId: order?.documentId ?? null,
    source: order?.source ?? null,
    originChannel: getOriginChannel(order),
    fulfillmentMethod: fulfillmentLabel(order?.fulfillmentMethod),
  };
}

export async function sendReadyTimeSmsForApprovedOrder(args: {
  orderDocumentId: string;
  contentTypeUid: 'api::customer-order.customer-order' | 'api::booking.booking';
}): Promise<void> {
  let orderForFailure: any = null;
  let recipientForFailure: string | null = null;
  let fromForFailure: string | null = null;
  let bodyForFailure: string | null = null;
  try {
    const order = await loadOrder(args.contentTypeUid, args.orderDocumentId);
    orderForFailure = order;

    if (!order) {
      recordTwilioSmsDiagnosticEvent({
        eventType: 'sms_order_not_found',
        ok: false,
        orderDocumentId: args.orderDocumentId,
        message: 'Order was approved, but the order record could not be loaded.',
      });
      return;
    }

    if (process.env.ORDER_CONFIRMATION_SMS_ENABLED === 'false') {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_disabled_by_env',
        ok: false,
        message: 'ORDER_CONFIRMATION_SMS_ENABLED=false.',
      });
      return;
    }

    if (order.restaurant?.readyTimeSmsEnabled === false) {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_disabled_for_restaurant',
        ok: false,
        message: 'Ready-time SMS is disabled for this restaurant.',
      });
      return;
    }

    const isPaidCardOrder = order.paymentMethod === 'card' && order.paymentStatus === 'paid';
    if (order.sendNotification === false && !isPaidCardOrder) {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_notification_disabled',
        ok: false,
        message: 'Order sendNotification is disabled.',
      });
      return;
    }

    const readyTime = resolveReadyTime(order);
    if (!readyTime) {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_missing_ready_time',
        ok: false,
        message: 'Estimated ready time is missing.',
        details: {
          estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
          date: order.date ?? null,
          time: order.time ?? null,
          dateTime: order.dateTime ?? null,
        },
      });
      return;
    }

    const metadata = getMetadata(order);
    if (metadata[SMS_CONFIRMATION_SENT_AT_KEY]) {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_already_sent',
        ok: true,
        messageSid: typeof metadata[SMS_CONFIRMATION_MESSAGE_SID_KEY] === 'string'
          ? metadata[SMS_CONFIRMATION_MESSAGE_SID_KEY]
          : null,
        message: 'Ready-time SMS was already sent for this order.',
      });
      return;
    }

    const to = normalizeSmsRecipient(order.guest?.phone);
    recipientForFailure = to || null;
    if (!to) {
      recordTwilioSmsDiagnosticEvent({
        ...baseLogArgs(order),
        eventType: 'sms_skipped_missing_phone',
        ok: false,
        message: 'Guest phone number is missing.',
      });
      return;
    }

    const from = resolveReadyTimeSmsSender(order.restaurant, to) ?? '';
    fromForFailure = from || null;
    const body = buildReadyTimeSmsMessage(order);
    if (!body) return;
    bodyForFailure = body;

    if (notificationChannel(order.restaurant) === 'whatsapp') {
      const whatsappTo = normalizeE164(order.guest?.phone);
      if (!whatsappTo) {
        recordTwilioSmsDiagnosticEvent({ ...baseLogArgs(order), eventType: 'whatsapp_skipped_invalid_phone', ok: false, recipient: to || null, body, message: 'WhatsApp requires an E.164 customer number; using SMS fallback.' });
      } else {
      const firstName = String(order.guest?.name ?? 'Cliente').trim().split(/\s+/)[0] || 'Cliente';
      const totalCandidates = [order.total, order.paymentAmount, order.subtotal, getMetadata(order).total]
        .map((value) => Number(String(value ?? '').replace(/€/g, '').replace(',', '.').trim()))
        .filter((value) => Number.isFinite(value) && value > 0);
      const rawWhatsappTotal = totalCandidates[0] ?? 0;
      const whatsappTotal = String(rawWhatsappTotal).replace(/€/g, '').trim().replace('.', ',') || '0';
      const template = whatsappTemplateForRestaurant(order.restaurant);
      const variables: Record<string, string> = {
        '1': firstName,
        '2': String(order.restaurant?.name ?? 'Ristorante').trim() || 'Ristorante',
        '3': String(order.documentId ?? 'Ordine').trim() || 'Ordine',
        '4': oneLineItems(order),
        '5': whatsappTotal,
        '6': order.fulfillmentMethod === 'delivery' ? 'Consegna a domicilio' : 'Ritiro al locale',
        '7': whatsappReadyTime(order),
        '8': String(order.restaurant?.phone ?? 'N/D').trim() || 'N/D',
      };
      if (template.menuLink) variables['9'] = template.menuLink;
      const whatsappFrom = whatsappSender(order.restaurant);
      recordTwilioSmsDiagnosticEvent({ ...baseLogArgs(order), eventType: 'whatsapp_send_attempt', ok: null, recipient: whatsappTo, from: whatsappFrom, body, message: 'Sending ready-time WhatsApp through Twilio.', details: { contentSid: template.contentSid, contentVariables: variables } });
      const callbackBase = process.env.PUBLIC_URL || process.env.STRAPI_PUBLIC_URL || '';
      const result = await sendWhatsapp({ to: whatsappTo, from: whatsappFrom, contentSid: template.contentSid, contentVariables: variables, statusCallback: callbackBase ? `${callbackBase.replace(/\/$/, '')}/api/public/twilio/whatsapp-status` : null });
      await markApprovalSmsSent(order, result?.sid ?? null);
      recordTwilioSmsDiagnosticEvent({ ...baseLogArgs(order), eventType: 'whatsapp_sent', ok: true, recipient: whatsappTo, from: result?.from ?? whatsappFrom, messageSid: result?.sid ?? null, body, message: 'Twilio accepted ready-time WhatsApp.', details: { status: result?.status ?? null } });
      return;
      }
    }

    recordTwilioSmsDiagnosticEvent({
      ...baseLogArgs(order),
      eventType: 'sms_send_attempt',
      ok: null,
      recipient: to,
      from: from || null,
      body,
      message: 'Sending ready-time SMS through Twilio.',
      details: {
        readyTimeKind: readyTime.kind,
        readyTimeLabel: readyTime.label,
        readyTimePhrase: readyTime.phrase,
        estimatedReadyMinutes: readyTime.estimatedReadyMinutes,
        date: order.date ?? null,
        time: order.time ?? null,
        dateTime: order.dateTime ?? null,
      },
    });

    const smsResult = await sendSms({
      to,
      from: from || null,
      body,
    });

    await markApprovalSmsSent(order, smsResult?.sid ?? null);
    recordTwilioSmsDiagnosticEvent({
      ...baseLogArgs(order),
      eventType: 'sms_sent',
      ok: true,
      recipient: to,
      from: smsResult?.from ?? (from || null),
      messageSid: smsResult?.sid ?? null,
      body,
      message: 'Twilio accepted ready-time SMS.',
      details: {
        sid: smsResult?.sid ?? null,
        status: smsResult?.status ?? null,
        errorCode: smsResult?.error_code ?? null,
        errorMessage: smsResult?.error_message ?? null,
        readyTimeKind: readyTime.kind,
        readyTimeLabel: readyTime.label,
        readyTimePhrase: readyTime.phrase,
      },
    });
    strapi.log.info(`[sms] order approval confirmation sent for ${order.documentId}${smsResult?.sid ? ` (${smsResult.sid})` : ''}`);
  } catch (err: any) {
    recordTwilioSmsDiagnosticEvent({
      ...(orderForFailure ? baseLogArgs(orderForFailure) : {}),
      eventType: 'sms_failed',
      ok: false,
      orderDocumentId: args.orderDocumentId,
      recipient: recipientForFailure,
      from: fromForFailure,
      body: bodyForFailure,
      message: err?.message ?? String(err),
    });
    strapi.log.error(`[sms] order approval confirmation failed for ${args.orderDocumentId}: ${err?.message ?? err}`);
  }
}

export async function recordReadyTimeSmsWaitingForApproval(args: {
  orderDocumentId: string;
  contentTypeUid: 'api::customer-order.customer-order' | 'api::booking.booking';
}): Promise<void> {
  try {
    const order = await loadOrder(args.contentTypeUid, args.orderDocumentId);
    if (!order) {
      recordTwilioSmsDiagnosticEvent({
        eventType: 'sms_order_not_found',
        ok: false,
        orderDocumentId: args.orderDocumentId,
        message: 'Order was created, but the order record could not be loaded for SMS diagnostics.',
      });
      return;
    }

    const to = normalizeSmsRecipient(order.guest?.phone);
    recordTwilioSmsDiagnosticEvent({
      ...baseLogArgs(order),
      eventType: 'sms_waiting_for_approval',
      ok: null,
      recipient: to || null,
      message: 'Order created. Ready-time SMS will send after the restaurant approves the order with an estimated ready time.',
      details: {
        status: order.status ?? null,
        hasPhone: Boolean(to),
        estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
        date: order.date ?? null,
        time: order.time ?? null,
        dateTime: order.dateTime ?? null,
      },
    });
  } catch (err: any) {
    recordTwilioSmsDiagnosticEvent({
      eventType: 'sms_diagnostic_failed',
      ok: false,
      orderDocumentId: args.orderDocumentId,
      message: err?.message ?? String(err),
    });
  }
}

export async function sendReadyTimeSmsTest(args: {
  restaurant: any;
  to: string;
  estimatedReadyMinutes: number;
  fulfillmentMethod?: string | null;
}): Promise<Record<string, unknown>> {
  const to = normalizeSmsRecipient(args.to);
  if (!to) throw new Error('Recipient phone number is required.');

  const minutes = Math.max(0, Math.round(Number(args.estimatedReadyMinutes)));
  const from = resolveReadyTimeSmsSender(args.restaurant, to) ?? '';
  const language = getSmsLanguage(args.restaurant?.slug);
  const fulfillmentMethod = fulfillmentLabel(args.fulfillmentMethod, language);
  const body = buildReadyTimeSmsMessage({
    documentId: 'TEST',
    estimatedReadyMinutes: minutes,
    fulfillmentMethod: args.fulfillmentMethod,
    restaurant: args.restaurant,
    guest: { name: 'Test customer' },
  });
  if (!body) throw new Error('Could not resolve ready time for the test SMS.');

  try {
    recordTwilioSmsDiagnosticEvent({
      eventType: 'sms_test_attempt',
      ok: null,
      restaurant: args.restaurant,
      recipient: to,
      from: from || null,
      fulfillmentMethod,
      body,
      message: 'Sending platform test SMS through Twilio.',
      details: { estimatedReadyMinutes: minutes },
    });

    const result = await sendSms({ to, from: from || null, body });
    recordTwilioSmsDiagnosticEvent({
      eventType: 'sms_test_sent',
      ok: true,
      restaurant: args.restaurant,
      recipient: to,
      from: result?.from ?? (from || null),
      messageSid: result?.sid ?? null,
      fulfillmentMethod,
      body,
      message: 'Twilio accepted platform test SMS.',
      details: {
        sid: result?.sid ?? null,
        status: result?.status ?? null,
        errorCode: result?.error_code ?? null,
        errorMessage: result?.error_message ?? null,
      },
    });
    return result;
  } catch (err: any) {
    recordTwilioSmsDiagnosticEvent({
      eventType: 'sms_test_failed',
      ok: false,
      restaurant: args.restaurant,
      recipient: to,
      from: from || null,
      fulfillmentMethod,
      body,
      message: err?.message ?? String(err),
    });
    throw err;
  }
}
