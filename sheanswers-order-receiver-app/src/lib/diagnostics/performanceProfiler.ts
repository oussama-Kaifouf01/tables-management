import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BookingQueryTarget } from '../queries/invalidateBookings';

const STORAGE_KEY = 'sor-performance-profile-v1';
const MAX_ENDPOINTS = 12;
const MAX_RECENT_EVENTS = 25;

export interface EndpointProfile {
  key: string;
  method: string;
  path: string;
  count: number;
  errorCount: number;
  totalDurationMs: number;
  averageDurationMs: number;
  maxDurationMs: number;
  lastDurationMs: number;
  lastStatusCode: number | null;
  lastFinishedAt: string;
}

export interface RecentPerformanceEvent {
  id: string;
  timestamp: string;
  category: 'fetch' | 'realtime' | 'invalidate';
  label: string;
  detail?: string;
  durationMs?: number;
}

export interface PerformanceProfileSnapshot {
  startedAt: string;
  lastUpdatedAt: string;
  fetches: {
    totalCount: number;
    totalErrors: number;
    endpoints: EndpointProfile[];
  };
  realtime: {
    openCount: number;
    closeCount: number;
    errorCount: number;
    messageCount: number;
    byType: Record<string, number>;
    lastEventAt: string | null;
    lastEventType: string | null;
  };
  invalidations: {
    scheduledCount: number;
    executedCount: number;
    coalescedCount: number;
    byTarget: Record<BookingQueryTarget, number>;
    lastExecutedAt: string | null;
  };
  recentEvents: RecentPerformanceEvent[];
}

let currentProfile: PerformanceProfileSnapshot = createEmptyProfile();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyProfile(): PerformanceProfileSnapshot {
  const now = nowIso();
  return {
    startedAt: now,
    lastUpdatedAt: now,
    fetches: {
      totalCount: 0,
      totalErrors: 0,
      endpoints: [],
    },
    realtime: {
      openCount: 0,
      closeCount: 0,
      errorCount: 0,
      messageCount: 0,
      byType: {},
      lastEventAt: null,
      lastEventType: null,
    },
    invalidations: {
      scheduledCount: 0,
      executedCount: 0,
      coalescedCount: 0,
      byTarget: {
        all: 0,
        orders: 0,
        reservations: 0,
      },
      lastExecutedAt: null,
    },
    recentEvents: [],
  };
}

function touchProfile() {
  currentProfile.lastUpdatedAt = nowIso();
  schedulePersist();
}

function schedulePersist() {
  if (persistTimer) return;

  persistTimer = setTimeout(() => {
    persistTimer = null;
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(currentProfile));
  }, 400);
}

function addRecentEvent(event: Omit<RecentPerformanceEvent, 'id' | 'timestamp'>) {
  currentProfile.recentEvents = [
    {
      id: makeId('perf'),
      timestamp: nowIso(),
      ...event,
    },
    ...currentProfile.recentEvents,
  ].slice(0, MAX_RECENT_EVENTS);
}

function updateEndpointProfile(
  method: string,
  path: string,
  durationMs: number,
  statusCode: number | null,
  ok: boolean,
) {
  const key = `${method.toUpperCase()} ${path}`;
  const existing = currentProfile.fetches.endpoints.find((endpoint) => endpoint.key === key);

  if (existing) {
    existing.count += 1;
    if (!ok) existing.errorCount += 1;
    existing.totalDurationMs += durationMs;
    existing.averageDurationMs = Math.round(existing.totalDurationMs / existing.count);
    existing.maxDurationMs = Math.max(existing.maxDurationMs, durationMs);
    existing.lastDurationMs = durationMs;
    existing.lastStatusCode = statusCode;
    existing.lastFinishedAt = nowIso();
  } else {
    currentProfile.fetches.endpoints.push({
      key,
      method: method.toUpperCase(),
      path,
      count: 1,
      errorCount: ok ? 0 : 1,
      totalDurationMs: durationMs,
      averageDurationMs: durationMs,
      maxDurationMs: durationMs,
      lastDurationMs: durationMs,
      lastStatusCode: statusCode,
      lastFinishedAt: nowIso(),
    });
  }

  currentProfile.fetches.endpoints.sort((left, right) => {
    if (right.totalDurationMs !== left.totalDurationMs) {
      return right.totalDurationMs - left.totalDurationMs;
    }

    return right.count - left.count;
  });
  currentProfile.fetches.endpoints = currentProfile.fetches.endpoints.slice(0, MAX_ENDPOINTS);
}

void (async () => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PerformanceProfileSnapshot | null;
    if (!parsed) return;
    currentProfile = parsed;
  } catch {
    currentProfile = createEmptyProfile();
  }
})();

export function recordFetchProfile(input: {
  method: string;
  path: string;
  durationMs: number;
  statusCode: number | null;
  ok: boolean;
}) {
  currentProfile.fetches.totalCount += 1;
  if (!input.ok) currentProfile.fetches.totalErrors += 1;
  updateEndpointProfile(input.method, input.path, input.durationMs, input.statusCode, input.ok);

  if (input.durationMs >= 700 || !input.ok) {
    addRecentEvent({
      category: 'fetch',
      label: `${input.method.toUpperCase()} ${input.path}`,
      detail: input.ok
        ? `slow request (${input.durationMs} ms)`
        : `failed with status ${input.statusCode ?? 'unknown'}`,
      durationMs: input.durationMs,
    });
  }

  touchProfile();
}

export function recordRealtimeProfile(eventType: 'open' | 'close' | 'error' | 'message', payloadType?: string) {
  const realtime = currentProfile.realtime;
  realtime.lastEventAt = nowIso();
  realtime.lastEventType = payloadType ? `${eventType}:${payloadType}` : eventType;

  switch (eventType) {
    case 'open':
      realtime.openCount += 1;
      break;
    case 'close':
      realtime.closeCount += 1;
      break;
    case 'error':
      realtime.errorCount += 1;
      addRecentEvent({
        category: 'realtime',
        label: 'socket_error',
      });
      break;
    case 'message':
      realtime.messageCount += 1;
      break;
  }

  if (payloadType) {
    realtime.byType[payloadType] = (realtime.byType[payloadType] ?? 0) + 1;
    if ((realtime.byType[payloadType] ?? 0) % 25 === 0) {
      addRecentEvent({
        category: 'realtime',
        label: payloadType,
        detail: `${realtime.byType[payloadType]} messages this session`,
      });
    }
  }

  touchProfile();
}

export function recordInvalidationProfile(
  target: BookingQueryTarget,
  phase: 'scheduled' | 'executed' | 'coalesced',
) {
  const invalidations = currentProfile.invalidations;

  if (phase === 'scheduled') invalidations.scheduledCount += 1;
  if (phase === 'executed') {
    invalidations.executedCount += 1;
    invalidations.byTarget[target] += 1;
    invalidations.lastExecutedAt = nowIso();
  }
  if (phase === 'coalesced') invalidations.coalescedCount += 1;

  if (phase !== 'coalesced' || invalidations.coalescedCount % 20 === 0) {
    addRecentEvent({
      category: 'invalidate',
      label: `invalidate_${phase}`,
      detail: `target=${target}`,
    });
  }

  touchProfile();
}

export async function getPerformanceProfile(): Promise<PerformanceProfileSnapshot> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return currentProfile;
    const parsed = JSON.parse(raw) as PerformanceProfileSnapshot | null;
    return parsed ?? currentProfile;
  } catch {
    return currentProfile;
  }
}

export async function clearPerformanceProfile(): Promise<void> {
  currentProfile = createEmptyProfile();
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(currentProfile));
}
