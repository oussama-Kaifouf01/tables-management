import * as SunmiPrinterLibrary from '@mitsuharu/react-native-sunmi-printer-library';
import { NativeModules } from 'react-native';
import type { Receipt } from '../format/receipt';
import { previewAdapter } from './previewAdapter';
import { sunmiAdapter } from './sunmiAdapter';

export interface PrinterAdapter {
  name: string;
  print: (receipt: Receipt) => Promise<void>;
}

export interface PrinterDiagnostics {
  adapter: PrinterAdapter['name'];
  nativeModuleLoaded: boolean;
  hasPrinter: boolean | null;
  model: string | null;
  serialNo: string | null;
  version: string | null;
}

export interface PrinterStatusSnapshot {
  action: string;
  label: string;
  detail: string;
  severity: 'info' | 'success' | 'warning' | 'error';
}

let cached: PrinterAdapter | null = null;
let printQueue: Promise<void> = Promise.resolve();

const PRINTER_CALL_TIMEOUT_MS = 3000;

function hasNativeSunmiModule(): boolean {
  const native = NativeModules as Record<string, unknown>;
  return !!native.SunmiPrinterLibrary;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([
    promise.then((value) => {
      if (timer) clearTimeout(timer);
      return value;
    }),
    timeout,
  ]);
}

export function getPrinter(): PrinterAdapter {
  if (cached) return cached;
  cached = hasNativeSunmiModule() ? sunmiAdapter : previewAdapter;
  return cached;
}

export async function printReceipt(receipt: Receipt): Promise<void> {
  const run = printQueue
    .catch(() => undefined)
    .then(() => getPrinter().print(receipt));
  printQueue = run.catch(() => undefined);
  await run;
}

export async function getPrinterDiagnostics(): Promise<PrinterDiagnostics> {
  const adapter = getPrinter();

  if (!hasNativeSunmiModule()) {
    return {
      adapter: adapter.name,
      nativeModuleLoaded: false,
      hasPrinter: null,
      model: null,
      serialNo: null,
      version: null,
    };
  }

  await withTimeout(
    SunmiPrinterLibrary.prepare().catch(() => undefined),
    PRINTER_CALL_TIMEOUT_MS,
    undefined,
  );

  const [info, state] = await Promise.all([
    withTimeout(
      SunmiPrinterLibrary.getPrinterInfo().catch(() => null),
      PRINTER_CALL_TIMEOUT_MS,
      null,
    ),
    withTimeout(
      SunmiPrinterLibrary.getPrinterState().catch(() => null),
      PRINTER_CALL_TIMEOUT_MS,
      null,
    ),
  ]);

  return {
    adapter: adapter.name,
    nativeModuleLoaded: true,
    hasPrinter: state ? state.value !== 505 : null,
    model: info?.printerModal ?? null,
    serialNo: info?.serialNumber ?? null,
    version: info?.printerVersion ?? null,
  };
}

export async function testPrinterReceipt(): Promise<void> {
  const now = new Date();
  await printReceipt({
    title: 'Sunmi printer test',
    lines: [
      'SUNMI PRINTER TEST',
      '===============================',
      `Time: ${now.toLocaleString()}`,
      '',
      'If you can read this,',
      'native printing is working.',
      '',
      '===============================',
      '',
      '',
    ],
  });
}

export function describePrinterStatusAction(action: string | number): PrinterStatusSnapshot {
  // Lazy-import to avoid a startup-time dependency on i18n init.
  const i18n = require('../i18n').default as { t: (k: string, opts?: Record<string, unknown>) => string };
  const code = typeof action === 'number' ? action : Number(action);
  const byValue = new Map<number, { key: string; severity: PrinterStatusSnapshot['severity'] }>([
    [1, { key: 'ready', severity: 'success' }],
    [2, { key: 'preparing', severity: 'warning' }],
    [3, { key: 'commError', severity: 'error' }],
    [4, { key: 'outOfPaper', severity: 'error' }],
    [5, { key: 'overheating', severity: 'warning' }],
    [6, { key: 'coverOpen', severity: 'error' }],
    [7, { key: 'cutterIssue', severity: 'error' }],
    [8, { key: 'cutterRecovered', severity: 'success' }],
    [9, { key: 'blackMarkMissing', severity: 'warning' }],
    [505, { key: 'noPrinter', severity: 'error' }],
    [507, { key: 'firmwareFailed', severity: 'error' }],
  ]);

  const snapshot = byValue.get(code);
  if (snapshot) {
    return {
      action: String(code),
      label: i18n.t(`printerStatus.${snapshot.key}.label`),
      detail: i18n.t(`printerStatus.${snapshot.key}.detail`),
      severity: snapshot.severity,
    };
  }

  return {
    action: typeof action === 'string' ? action : String(action),
    label: i18n.t('printerStatus.generic.label'),
    detail: Number.isFinite(code) ? i18n.t('printerStatus.generic.detail', { code }) : String(action),
    severity: 'info',
  };
}

export async function getCurrentPrinterStatus(): Promise<PrinterStatusSnapshot | null> {
  if (!hasNativeSunmiModule()) {
    return null;
  }

  try {
    await withTimeout(
      SunmiPrinterLibrary.prepare().catch(() => undefined),
      PRINTER_CALL_TIMEOUT_MS,
      undefined,
    );
    const state = await withTimeout(
      SunmiPrinterLibrary.getPrinterState().catch(() => null),
      PRINTER_CALL_TIMEOUT_MS,
      null,
    );
    if (!state) return null;
    return describePrinterStatusAction(state.value);
  } catch {
    return null;
  }
}
