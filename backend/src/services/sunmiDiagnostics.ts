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
