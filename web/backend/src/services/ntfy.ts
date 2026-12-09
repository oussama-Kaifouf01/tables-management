import type { SunmiDiagnosticLogEntry } from './sunmiDiagnostics';

type RestaurantRef = {
  languageCode?: string | null;
  documentId?: string | null;
  name?: string | null;
  slug?: string | null;
};

type NotifyOrderFailureArgs = {
  restaurant?: RestaurantRef | null;
  error: string;
  source?: string | null;
  fulfillmentMethod?: string | null;
  asap?: boolean;
  guestName?: string | null;
  guestPhone?: string | null;
  date?: string | null;
  time?: string | null;
  details?: unknown;
};

type NotifyOrderEventArgs = {
  orderDocumentId?: string | null;
  eventType: string;
  title: string;
  message: string;
  restaurant?: RestaurantRef | null;
  priority?: 'default' | 'low' | 'high' | 'urgent';
  tags?: string[];
  details?: unknown;
};

const DEFAULT_BASE_URL = 'https://ntfy.sheanswers.com';
const MAX_BODY_CHARS = 3500;

function enabled() {
  return process.env.NTFY_ENABLED !== 'false' && !!getToken();
}

export function isNtfyConfigured() {
  return enabled();
}

function getBaseUrl() {
  return (process.env.NTFY_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
}

function getToken() {
  return (process.env.NTFY_TOKEN || '').trim();
}

function sanitizeTopicPart(value: unknown) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function getRestaurantNtfyTopic(restaurant?: RestaurantRef | null) {
  const prefix = sanitizeTopicPart(process.env.NTFY_TOPIC_PREFIX || 'sheanswers-restaurant');
  const slug = sanitizeTopicPart(restaurant?.slug || restaurant?.name || 'unknown');
  const suffix = sanitizeTopicPart(restaurant?.documentId || '').slice(0, 12);
  return [prefix, slug, suffix].filter(Boolean).join('-');
}

function priorityValue(priority: NotifyOrderEventArgs['priority']) {
  if (priority === 'urgent') return '5';
  if (priority === 'high') return '4';
  if (priority === 'low') return '2';
  return '3';
}

function jsonSafe(value: unknown) {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

function stringifyDetails(details: unknown) {
  if (details === undefined || details === null) return '';
  const text = JSON.stringify(jsonSafe(details), null, 2);
  return text.length > MAX_BODY_CHARS
    ? `${text.slice(0, MAX_BODY_CHARS)}\n...truncated`
    : text;
}

async function publishToTopic(topic: string, args: {
  title: string;
  message: string;
  priority?: NotifyOrderEventArgs['priority'];
  tags?: string[];
  details?: unknown;
}) {
  if (!enabled()) return false;

  const details = stringifyDetails(args.details);
  const body = details ? `${args.message}\n\n${details}` : args.message;

  try {
    const response = await fetch(`${getBaseUrl()}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getToken()}`,
        Title: args.title,
        Priority: priorityValue(args.priority),
        ...(args.tags?.length ? { Tags: args.tags.join(',') } : {}),
      },
      body,
    });

    if (!response.ok) {
      throw new Error(`ntfy HTTP ${response.status}: ${await response.text()}`);
    }
    return true;
  } catch (err: any) {
    strapi?.log?.warn?.(`[ntfy] publish failed for topic ${topic}: ${err?.message ?? err}`);
    return false;
  }
}

export async function notifyRestaurantTopicReady(restaurant?: RestaurantRef | null) {
  const topic = getRestaurantNtfyTopic(restaurant);
  await publishToTopic(topic, {
    title: restaurant?.languageCode?.startsWith('it') ? 'Notifiche del ristorante pronte' : 'Restaurant ntfy topic ready',
    message: restaurant?.languageCode?.startsWith('it') ? `Notifiche attivate per ${restaurant?.name ?? restaurant?.slug ?? 'il ristorante'}.` : `Notifications are enabled for ${restaurant?.name ?? restaurant?.slug ?? 'restaurant'}.`,
    priority: 'low',
    tags: ['bell'],
    details: {
      topic,
      restaurant,
      subscribeUrl: `${getBaseUrl()}/${topic}`,
    },
  });
}

export async function notifyOrderEvent(args: NotifyOrderEventArgs) {
  await publishToTopic(getRestaurantNtfyTopic(args.restaurant), {
    title: args.title,
    message: args.message,
    priority: args.priority,
    tags: args.tags,
    details: {
      eventType: args.eventType,
      orderDocumentId: args.orderDocumentId ?? null,
      restaurant: args.restaurant ?? null,
      ...(args.details === undefined ? {} : { details: args.details }),
    },
  });
}

export async function notifyOrderFailed(args: NotifyOrderFailureArgs) {
  await notifyOrderEvent({
    eventType: 'order_failed',
    title: `${args.restaurant?.languageCode?.startsWith('it') ? 'Ordine non riuscito' : 'Order failed'} - ${args.restaurant?.name ?? args.restaurant?.slug ?? 'restaurant'}`,
    message: args.error,
    restaurant: args.restaurant,
    priority: 'urgent',
    tags: ['x'],
    details: {
      source: args.source ?? null,
      fulfillmentMethod: args.fulfillmentMethod ?? null,
      asap: args.asap ?? null,
      guestName: args.guestName ?? null,
      guestPhone: args.guestPhone ?? null,
      date: args.date ?? null,
      time: args.time ?? null,
      details: args.details ?? null,
    },
  });
}

export async function notifySunmiDiagnostic(entry: SunmiDiagnosticLogEntry) {
  const ok = entry.ok === true;
  const failed = entry.ok === false;
  const titlePrefix = failed ? 'Sunmi issue' : ok ? 'Sunmi event' : 'Sunmi log';
  await notifyOrderEvent({
    eventType: entry.eventType,
    title: `${titlePrefix} - ${entry.restaurantName ?? entry.restaurantSlug ?? 'restaurant'}`,
    message: entry.message ?? entry.eventType,
    restaurant: {
      documentId: entry.restaurantDocumentId,
      name: entry.restaurantName,
      slug: entry.restaurantSlug,
    },
    orderDocumentId: entry.orderDocumentId,
    priority: failed ? 'high' : 'low',
    tags: failed ? ['warning'] : ['information_source'],
    details: entry,
  });
}
