import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform, type AppStateStatus } from 'react-native';

const LOGS_KEY = 'sor-crash-logs-v1';
const SESSION_KEY = 'sor-crash-session-v1';
const MAX_RECORDS = 20;
const MAX_BREADCRUMBS = 40;

export type CrashRecordKind =
  | 'fatal_js'
  | 'nonfatal_js'
  | 'error_boundary'
  | 'unhandled_rejection'
  | 'unclean_exit';

export interface CrashBreadcrumb {
  timestamp: string;
  category: string;
  message: string;
  data?: string;
}

export interface CrashSessionSnapshot {
  sessionId: string;
  startedAt: string;
  lastUpdatedAt: string;
  lastAppState: AppStateStatus | 'unknown';
  lastRoute: string | null;
  breadcrumbs: CrashBreadcrumb[];
  environment: 'development' | 'production';
}

export interface CrashRecord {
  id: string;
  kind: CrashRecordKind;
  timestamp: string;
  fatal: boolean;
  sessionId: string | null;
  appState: AppStateStatus | 'unknown';
  route: string | null;
  message: string;
  stack?: string;
  componentStack?: string;
  breadcrumbs: CrashBreadcrumb[];
}

export interface CrashDiagnosticsSnapshot {
  currentSession: CrashSessionSnapshot | null;
  records: CrashRecord[];
}

let installed = false;
let currentSession: CrashSessionSnapshot | null = null;
let previousGlobalHandler: ((error: Error, isFatal?: boolean) => void) | null = null;
let removeUnhandledRejectionListener: (() => void) | null = null;
let appStateSubscription: { remove: () => void } | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function trimItems<T>(items: T[], max: number): T[] {
  return items.length <= max ? items : items.slice(items.length - max);
}

function toText(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string') return value;

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function serializeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      message: error.message || error.name || 'Unknown error',
      stack: error.stack,
    };
  }

  if (typeof error === 'string') {
    return { message: error };
  }

  const text = toText(error);
  return { message: text || 'Unknown error' };
}

async function readRecords(): Promise<CrashRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(LOGS_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CrashRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeRecords(records: CrashRecord[]): Promise<void> {
  await AsyncStorage.setItem(LOGS_KEY, JSON.stringify(records));
}

async function persistSession(): Promise<void> {
  if (!currentSession) return;
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(currentSession));
}

function pushBreadcrumb(category: string, message: string, data?: unknown): void {
  if (!currentSession) return;

  currentSession = {
    ...currentSession,
    lastUpdatedAt: nowIso(),
    breadcrumbs: trimItems(
      [
        ...currentSession.breadcrumbs,
        {
          timestamp: nowIso(),
          category,
          message,
          data: toText(data),
        },
      ],
      MAX_BREADCRUMBS,
    ),
  };

  void persistSession();
}

async function appendRecord(
  partial: Omit<CrashRecord, 'id' | 'timestamp' | 'sessionId' | 'appState' | 'route' | 'breadcrumbs'>,
): Promise<void> {
  const snapshot = currentSession;
  const record: CrashRecord = {
    id: makeId('crash'),
    timestamp: nowIso(),
    sessionId: snapshot?.sessionId ?? null,
    appState: snapshot?.lastAppState ?? 'unknown',
    route: snapshot?.lastRoute ?? null,
    breadcrumbs: snapshot?.breadcrumbs ?? [],
    ...partial,
  };

  const records = await readRecords();
  const next = [record, ...records].slice(0, MAX_RECORDS);
  await writeRecords(next);
}

async function recoverPreviousSession(): Promise<void> {
  if (__DEV__) {
    return;
  }

  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return;

    const previous = JSON.parse(raw) as CrashSessionSnapshot | null;
    if (!previous) return;

    if (previous.lastAppState === 'active' || previous.lastAppState === 'inactive') {
      const record: CrashRecord = {
        id: makeId('crash'),
        kind: 'unclean_exit',
        timestamp: nowIso(),
        fatal: true,
        sessionId: previous.sessionId,
        appState: previous.lastAppState,
        route: previous.lastRoute,
        message: `Previous session ended unexpectedly while app state was "${previous.lastAppState}".`,
        breadcrumbs: previous.breadcrumbs ?? [],
      };

      const records = await readRecords();
      await writeRecords([record, ...records].slice(0, MAX_RECORDS));
    }
  } catch {
    // Ignore malformed session state.
  }
}

function installGlobalErrorHandler(): void {
  const errorUtils = (globalThis as { ErrorUtils?: any }).ErrorUtils;
  if (!errorUtils?.setGlobalHandler) {
    return;
  }

  previousGlobalHandler = errorUtils.getGlobalHandler?.() ?? null;
  errorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    const details = serializeError(error);
    pushBreadcrumb('error', details.message);
    void appendRecord({
      kind: isFatal ? 'fatal_js' : 'nonfatal_js',
      fatal: !!isFatal,
      message: details.message,
      stack: details.stack,
    });

    if (previousGlobalHandler) {
      previousGlobalHandler(error, isFatal);
    }
  });
}

function installUnhandledRejectionHandler(): void {
  const handler = (event: any) => {
    const details = serializeError(event?.reason ?? event);
    pushBreadcrumb('promise', details.message);
    void appendRecord({
      kind: 'unhandled_rejection',
      fatal: false,
      message: details.message,
      stack: details.stack,
    });
  };

  if (typeof (globalThis as any).addEventListener === 'function') {
    (globalThis as any).addEventListener('unhandledrejection', handler);
    removeUnhandledRejectionListener = () => {
      (globalThis as any).removeEventListener?.('unhandledrejection', handler);
    };
    return;
  }

  const previous = (globalThis as any).onunhandledrejection;
  (globalThis as any).onunhandledrejection = handler;
  removeUnhandledRejectionListener = () => {
    (globalThis as any).onunhandledrejection = previous ?? null;
  };
}

async function bootstrapSession(): Promise<void> {
  await recoverPreviousSession();

  currentSession = {
    sessionId: makeId('session'),
    startedAt: nowIso(),
    lastUpdatedAt: nowIso(),
    lastAppState: AppState.currentState,
    lastRoute: null,
    breadcrumbs: [],
    environment: __DEV__ ? 'development' : 'production',
  };

  pushBreadcrumb('session', 'app_started', {
    platform: Platform.OS,
    platformVersion: Platform.Version,
    environment: currentSession.environment,
  });

  await persistSession();
}

export function installCrashReporter(): () => void {
  if (installed) {
    return () => {};
  }

  installed = true;
  void bootstrapSession();
  installGlobalErrorHandler();
  installUnhandledRejectionHandler();

  appStateSubscription = AppState.addEventListener('change', (nextState) => {
    if (!currentSession) return;

    currentSession = {
      ...currentSession,
      lastAppState: nextState,
      lastUpdatedAt: nowIso(),
    };

    pushBreadcrumb('app_state', nextState);
    void persistSession();
  });

  return () => {
    installed = false;

    if (appStateSubscription) {
      appStateSubscription.remove();
      appStateSubscription = null;
    }

    if (removeUnhandledRejectionListener) {
      removeUnhandledRejectionListener();
      removeUnhandledRejectionListener = null;
    }

    const errorUtils = (globalThis as { ErrorUtils?: any }).ErrorUtils;
    if (errorUtils?.setGlobalHandler && previousGlobalHandler) {
      errorUtils.setGlobalHandler(previousGlobalHandler);
    }

    previousGlobalHandler = null;
  };
}

export function setCrashReporterRoute(routeName: string | null | undefined): void {
  if (!routeName || !currentSession || currentSession.lastRoute === routeName) {
    return;
  }

  currentSession = {
    ...currentSession,
    lastRoute: routeName,
    lastUpdatedAt: nowIso(),
  };

  pushBreadcrumb('navigation', routeName);
  void persistSession();
}

export function captureBoundaryError(error: Error, componentStack?: string): void {
  const details = serializeError(error);
  pushBreadcrumb('boundary', details.message);
  void appendRecord({
    kind: 'error_boundary',
    fatal: false,
    message: details.message,
    stack: details.stack,
    componentStack,
  });
}

export function logCrashBreadcrumb(category: string, message: string, data?: unknown): void {
  pushBreadcrumb(category, message, data);
}

export async function getCrashDiagnostics(): Promise<CrashDiagnosticsSnapshot> {
  const [sessionRaw, records] = await Promise.all([
    AsyncStorage.getItem(SESSION_KEY),
    readRecords(),
  ]);

  let parsedSession: CrashSessionSnapshot | null = null;
  if (sessionRaw) {
    try {
      parsedSession = JSON.parse(sessionRaw) as CrashSessionSnapshot;
    } catch {
      parsedSession = null;
    }
  }

  return {
    currentSession: currentSession ?? parsedSession,
    records,
  };
}

export async function clearCrashDiagnostics(): Promise<void> {
  await AsyncStorage.removeItem(LOGS_KEY);
}
