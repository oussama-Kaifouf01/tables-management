import fs from 'fs';
import path from 'path';
import { notifySunmiDiagnostic } from './ntfy';

export interface SunmiDiagnosticLogEntry {
  id: string;
  timestamp: string;
  eventType: string;
  ok: boolean | null;
  restaurantDocumentId: string | null;
  restaurantName: string | null;
  restaurantSlug: string | null;
  deviceId: string | null;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  pushTokenDocumentId: string | null;
  orderDocumentId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  message: string | null;
  details: unknown;
}

interface RecordSunmiDiagnosticArgs {
  eventType: string;
  ok?: boolean | null;
  restaurant?: {
    documentId?: string | null;
    name?: string | null;
    slug?: string | null;
  } | null;
  deviceId?: string | null;
  deviceName?: string | null;
  platform?: string | null;
  appVersion?: string | null;
  pushTokenDocumentId?: string | null;
  orderDocumentId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  message?: string | null;
  details?: unknown;
}

interface PushTokenDevice {
  documentId?: string | null;
  deviceId?: string | null;
  deviceName?: string | null;
  platform?: string | null;
  appVersion?: string | null;
  nativeToken?: string | null;
}

interface LiveAndroidReceiver {
  deviceId?: string | null;
  deviceName?: string | null;
  platform?: string | null;
  appVersion?: string | null;
}

const LOG_PATH = path.join(__dirname, '../../config/sunmiDiagnosticsLog.json');
const MAX_LOGS = 1000;

let cache: SunmiDiagnosticLogEntry[] | null = null;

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

function readLogs(): SunmiDiagnosticLogEntry[] {
  if (cache) return cache;

  try {
    const raw = fs.readFileSync(LOG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    cache = Array.isArray(parsed) ? (parsed as SunmiDiagnosticLogEntry[]) : [];
  } catch {
    cache = [];
  }

  return cache;
}

function writeLogs(logs: SunmiDiagnosticLogEntry[]): void {
  cache = logs.slice(0, MAX_LOGS);
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.writeFileSync(LOG_PATH, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // Diagnostics should never break the order flow.
  }
}

export function recordSunmiDiagnosticEvent(args: RecordSunmiDiagnosticArgs): SunmiDiagnosticLogEntry {
  const entry: SunmiDiagnosticLogEntry = {
    id: makeId(),
    timestamp: new Date().toISOString(),
    eventType: args.eventType,
    ok: args.ok ?? null,
    restaurantDocumentId: args.restaurant?.documentId ?? null,
    restaurantName: args.restaurant?.name ?? null,
    restaurantSlug: args.restaurant?.slug ?? null,
    deviceId: args.deviceId ?? null,
    deviceName: args.deviceName ?? null,
    platform: args.platform ?? null,
    appVersion: args.appVersion ?? null,
    pushTokenDocumentId: args.pushTokenDocumentId ?? null,
    orderDocumentId: args.orderDocumentId ?? null,
    ipAddress: args.ipAddress ?? null,
    userAgent: args.userAgent ?? null,
    message: args.message ?? null,
    details: cloneJsonSafe(args.details),
  };

  const logs = readLogs();
  writeLogs([entry, ...logs]);
  void notifySunmiDiagnostic(entry);
  return entry;
}

export function recordNativeFcmSkippedTargets(args: {
  restaurant: { documentId: string; name?: string | null; slug?: string | null };
  orderDocumentId: string;
  tokenDevices: PushTokenDevice[];
  liveReceivers?: LiveAndroidReceiver[];
}): void {
  const androidRows = args.tokenDevices.filter((device) => device.platform === 'android');
  const liveByDeviceId = new Map(
    (args.liveReceivers ?? [])
      .filter((receiver) => receiver.platform === 'android' && receiver.deviceId)
      .map((receiver) => [receiver.deviceId as string, receiver]),
  );
  const rowsByDeviceId = new Map(
    androidRows
      .filter((device) => device.deviceId)
      .map((device) => [device.deviceId as string, device]),
  );
  const devicesWithNativeTokens = new Set(
    androidRows
      .filter((device) => typeof device.nativeToken === 'string' && device.nativeToken.trim() && device.deviceId)
      .map((device) => device.deviceId as string),
  );
  const skipped = new Map<string, {
    device: PushTokenDevice | LiveAndroidReceiver;
    row?: PushTokenDevice;
    isWebSocketConnected: boolean;
  }>();

  for (const row of androidRows) {
    if (typeof row.nativeToken === 'string' && row.nativeToken.trim()) continue;
    if (row.deviceId && devicesWithNativeTokens.has(row.deviceId)) continue;
    const key = row.deviceId || `push-token:${row.documentId ?? 'unknown'}`;
    skipped.set(key, { device: row, row, isWebSocketConnected: Boolean(row.deviceId && liveByDeviceId.has(row.deviceId)) });
  }

  for (const receiver of args.liveReceivers ?? []) {
    if (receiver.platform !== 'android' || !receiver.deviceId || rowsByDeviceId.has(receiver.deviceId)) continue;
    skipped.set(receiver.deviceId, { device: receiver, isWebSocketConnected: true });
  }

  for (const { device, row, isWebSocketConnected } of skipped.values()) {
    const hasNativeToken = typeof row?.nativeToken === 'string' && Boolean(row.nativeToken.trim());
    recordSunmiDiagnosticEvent({
      eventType: 'server_native_fcm_skipped',
      ok: false,
      restaurant: args.restaurant,
      deviceId: device.deviceId ?? null,
      deviceName: device.deviceName ?? null,
      platform: device.platform ?? 'android',
      appVersion: device.appVersion ?? null,
      pushTokenDocumentId: row?.documentId ?? null,
      orderDocumentId: args.orderDocumentId,
      message: row
        ? 'Android receiver has no registered native FCM token; native push was skipped.'
        : 'Online Android receiver has no push-token registration; native push was skipped.',
      details: {
        reason: row ? 'NATIVE_TOKEN_MISSING' : 'NO_PUSH_TOKEN_REGISTRATION',
        hasNativeToken,
        isWebSocketConnected,
      },
    });
  }
}

export function listSunmiDiagnosticLogs(filters: {
  restaurantDocumentId?: string;
  orderDocumentId?: string;
  deviceId?: string;
  limit?: number;
} = {}): SunmiDiagnosticLogEntry[] {
  const limit = Math.min(Math.max(Number(filters.limit ?? 300), 1), MAX_LOGS);
  return readLogs()
    .filter((entry) => !filters.restaurantDocumentId || entry.restaurantDocumentId === filters.restaurantDocumentId)
    .filter((entry) => !filters.orderDocumentId || entry.orderDocumentId === filters.orderDocumentId)
    .filter((entry) => !filters.deviceId || entry.deviceId === filters.deviceId)
    .slice(0, limit);
}

export function clearSunmiDiagnosticLogs(): void {
  writeLogs([]);
}
