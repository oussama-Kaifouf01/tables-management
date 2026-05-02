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
  const code = typeof action === 'number' ? action : Number(action);
  const byValue = new Map<number, Omit<PrinterStatusSnapshot, 'action'>>([
    [1, { label: 'Printer ready', detail: 'The Sunmi printer is ready to print.', severity: 'success' }],
    [2, { label: 'Preparing printer', detail: 'The printer is waking up or initializing.', severity: 'warning' }],
    [3, { label: 'Communication error', detail: 'The app could not communicate with the Sunmi printer service.', severity: 'error' }],
    [4, { label: 'Out of paper', detail: 'Reload the paper roll and run the printer test again.', severity: 'error' }],
    [5, { label: 'Printer overheating', detail: 'Let the printer cool down before sending more jobs.', severity: 'warning' }],
    [6, { label: 'Cover open', detail: 'Close the printer cover fully before trying again.', severity: 'error' }],
    [7, { label: 'Cutter issue', detail: 'The paper cutter is reporting a fault and may need manual attention.', severity: 'error' }],
    [8, { label: 'Cutter recovered', detail: 'The cutter recovered and the printer is operational again.', severity: 'success' }],
    [9, { label: 'Black mark missing', detail: 'The printer could not detect a black mark on the label stock.', severity: 'warning' }],
    [505, { label: 'No printer detected', detail: 'The native module is loaded, but no Sunmi printer service responded on this device.', severity: 'error' }],
    [507, { label: 'Firmware update failed', detail: 'The printer firmware update failed and may require device maintenance.', severity: 'error' }],
  ]);

  const snapshot = byValue.get(code);
  if (snapshot) {
    return {
      action: String(code),
      ...snapshot,
    };
  }

  return {
    action: typeof action === 'string' ? action : String(action),
    label: 'Printer status update',
    detail: Number.isFinite(code) ? `Printer state ${code}` : String(action),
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
