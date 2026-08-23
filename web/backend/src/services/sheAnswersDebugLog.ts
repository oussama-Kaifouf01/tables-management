type DebugSource = 'she_answers' | 'website' | 'unknown';

export interface SheAnswersDebugLogEntry {
  id: string;
  timestamp: string;
  agentId: string;
  restaurantSlug: string;
  restaurantName: string;
  source: DebugSource;
  toolName: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  request: {
    query: Record<string, unknown>;
    body: unknown;
  };
  response: unknown;
  error?: string;
}

const MAX_LOGS = 300;
const logs: SheAnswersDebugLogEntry[] = [];

function cloneJsonSafe(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

function inferToolName(path: string): string {
  if (path.endsWith('/api/public/menu')) return 'get_menu';
  if (path.endsWith('/api/public/agent-menu')) return 'get_menu';
  if (path.endsWith('/api/public/order-settings')) return 'check_order_settings';
  if (path.endsWith('/api/public/order-availability')) return 'check_order_availability';
  if (path.endsWith('/api/public/orders')) return 'create_order';
  if (path.endsWith('/api/public/reservations')) return 'create_reservation';
  if (path.endsWith('/api/public/bookings')) return 'create_order_or_booking';
  return path;
}

function extractSlug(ctx: any): string | null {
  const body = ctx.request.body as Record<string, unknown> | undefined;
  const query = ctx.query as Record<string, unknown> | undefined;
  const slug = body?.restaurantSlug ?? body?.slug ?? query?.slug;
  return typeof slug === 'string' && slug.trim() ? slug.trim() : null;
}

function extractSource(ctx: any): DebugSource {
  const body = ctx.request.body as Record<string, unknown> | undefined;
  const query = ctx.query as Record<string, unknown> | undefined;
  const source = body?.source ?? query?.source;
  if (source === 'she_answers' || source === 'website') return source;
  return 'unknown';
}

export function isSheAnswersDebuggablePublicPath(path: string): boolean {
  return (
    path.endsWith('/api/public/menu') ||
    path.endsWith('/api/public/agent-menu') ||
    path.endsWith('/api/public/order-settings') ||
    path.endsWith('/api/public/order-availability') ||
    path.endsWith('/api/public/orders') ||
    path.endsWith('/api/public/reservations') ||
    path.endsWith('/api/public/bookings')
  );
}

export async function recordSheAnswersPublicExchange(args: {
  strapi: any;
  ctx: any;
  startedAt: number;
  error?: unknown;
}): Promise<void> {
  const slug = extractSlug(args.ctx);
  if (!slug) return;

  const restaurants = await args.strapi.documents('api::restaurant.restaurant').findMany({
    filters: { slug: { $eq: slug } },
    fields: ['name', 'slug', 'elevenlabsAgentId'],
  });
  const restaurant = restaurants?.[0];
  if (!restaurant?.elevenlabsAgentId) return;

  logs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    agentId: restaurant.elevenlabsAgentId,
    restaurantSlug: restaurant.slug,
    restaurantName: restaurant.name,
    source: extractSource(args.ctx),
    toolName: inferToolName(args.ctx.path),
    method: args.ctx.method,
    path: args.ctx.path,
    status: args.ctx.status,
    durationMs: Date.now() - args.startedAt,
    request: {
      query: cloneJsonSafe(args.ctx.query) as Record<string, unknown>,
      body: cloneJsonSafe(args.ctx.request.body),
    },
    response: cloneJsonSafe(args.ctx.body),
    error: args.error instanceof Error ? args.error.message : args.error ? String(args.error) : undefined,
  });

  if (logs.length > MAX_LOGS) logs.length = MAX_LOGS;
}

export function listSheAnswersDebugLogs(agentId: string): SheAnswersDebugLogEntry[] {
  return logs.filter((entry) => entry.agentId === agentId);
}

export function clearSheAnswersDebugLogs(agentId: string): void {
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    if (logs[i].agentId === agentId) logs.splice(i, 1);
  }
}
