import * as SunmiPrinterLibrary from '@mitsuharu/react-native-sunmi-printer-library';
import { Image, NativeModules } from 'react-native';
import type { Receipt } from '../format/receipt';
import type { PrinterAdapter } from './index';
import { printPreviewBus } from './previewAdapter';

// 58mm Sunmi printers print at 384px wide; 80mm at 576px wide.
const PRINTER_MAX_WIDTH = 384;

function getImageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      url,
      (width, height) => resolve({ width, height }),
      (err) => {
        console.warn('[sunmiAdapter] Image.getSize failed', err);
        resolve(null);
      },
    );
  });
}

async function fetchImageAsBase64(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn('[sunmiAdapter] logo fetch failed', response.status);
      return null;
    }
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result;
        if (typeof result !== 'string') return resolve(null);
        // strip data URL prefix → printImage expects raw base64
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    console.warn('[sunmiAdapter] logo fetch error', err);
    return null;
  }
}

async function printQrBlock(qr: { data: string; caption?: string }): Promise<void> {
  try {
    await withTimeout(
      SunmiPrinterLibrary.setAlignment('center'),
      PRINTER_CALL_TIMEOUT_MS,
      'setAlignment(center)-qr',
    );
    // moduleSize 5 + 'middle' (M, ~15%) ECL keeps the QR compact on 58mm
    // paper while still recovering from minor smudges. Bump moduleSize up
    // (max 16) if the print is too small to scan reliably.
    await withTimeout(
      SunmiPrinterLibrary.printQRCode(qr.data, 5, 'middle'),
      PRINTER_CALL_TIMEOUT_MS * 2,
      'printQRCode',
    );
    await withTimeout(SunmiPrinterLibrary.lineWrap(1), PRINTER_CALL_TIMEOUT_MS, 'lineWrap-after-qr');
    if (qr.caption) {
      await withTimeout(
        SunmiPrinterLibrary.printText(`${qr.caption}\n`),
        PRINTER_CALL_TIMEOUT_MS,
        'printText-qr-caption',
      );
    }
  } catch (err) {
    console.warn('[sunmiAdapter] QR print failed', err);
  } finally {
    await withTimeout(
      SunmiPrinterLibrary.setAlignment('left'),
      PRINTER_CALL_TIMEOUT_MS,
      'setAlignment(left)-after-qr',
    ).catch(() => undefined);
  }
}

async function printBase64Image(base64: string, pixelWidth: number, label: string): Promise<boolean> {
  try {
    await withTimeout(
      SunmiPrinterLibrary.setAlignment('center'),
      PRINTER_CALL_TIMEOUT_MS,
      `setAlignment(center)-${label}`,
    );
    await withTimeout(
      SunmiPrinterLibrary.printImage(base64, pixelWidth, 'binary'),
      PRINTER_CALL_TIMEOUT_MS * 2,
      `printImage-${label}`,
    );
    return true;
  } catch (err) {
    console.warn(`[sunmiAdapter] ${label} image print failed`, err);
    return false;
  }
}

const NativeSunmi = (NativeModules as Record<string, any>).SunmiPrinterLibrary;

const PRINTER_CALL_TIMEOUT_MS = 5000;
const RECEIPT_BASE_FONT_SIZE = 26;

function formatPrinterError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Sunmi printer call timed out: ${label}`)), ms);
  });
  return Promise.race([
    promise.then((value) => {
      if (timer) clearTimeout(timer);
      return value;
    }),
    timeout,
  ]);
}

let prepareAttempted = false;
let preparePromise: Promise<void> | null = null;

async function tryStep(label: string, fn: () => Promise<unknown>, ms: number): Promise<boolean> {
  const t0 = Date.now();
  try {
    await withTimeout(fn(), ms, label);
    console.log(`[sunmiAdapter] ${label} OK (${Date.now() - t0}ms)`);
    return true;
  } catch (err) {
    console.warn(`[sunmiAdapter] ${label} FAILED after ${Date.now() - t0}ms`, err);
    return false;
  }
}

async function tryPrepare(): Promise<void> {
  if (prepareAttempted) return;
  if (!preparePromise) {
    preparePromise = (async () => {
      const prepared = await tryStep(
        'prepare',
        () => SunmiPrinterLibrary.prepare(),
        5000,
      );
      if (!prepared) {
        if (NativeSunmi?.connect) {
          await tryStep('connect', () => NativeSunmi.connect(), 4000);
        }
        if (NativeSunmi?.printerInit) {
          await tryStep('printerInit', () => NativeSunmi.printerInit(), 4000);
        }
      }
      prepareAttempted = true;
    })();
  }
  return preparePromise;
}

export const sunmiAdapter: PrinterAdapter = {
  name: 'sunmi',
  async print(receipt: Receipt) {
    try {
      await tryPrepare();

      if (receipt.logoUrl) {
        const base64 = await fetchImageAsBase64(receipt.logoUrl);
        if (base64) {
          // The Sunmi native code does `pixelWidth / sourceWidth * h` with
          // integer division — passing a pixelWidth larger than the source
          // width yields a 0-height bitmap and fails. Use the source width
          // (capped at the printer max) so the ratio is always 1.
          const size = await getImageSize(receipt.logoUrl);
          const sourceWidth = size?.width ?? PRINTER_MAX_WIDTH;
          const pixelWidth = Math.max(1, Math.min(sourceWidth, PRINTER_MAX_WIDTH));
          try {
            const printed = await printBase64Image(base64, pixelWidth, 'logo');
            if (!printed) throw new Error('logo image print failed');
            await withTimeout(
              SunmiPrinterLibrary.lineWrap(1),
              PRINTER_CALL_TIMEOUT_MS,
              'lineWrap-after-logo',
            );
            await withTimeout(
              SunmiPrinterLibrary.setAlignment('left'),
              PRINTER_CALL_TIMEOUT_MS,
              'setAlignment(left)',
            );
          } catch (err) {
            console.warn(
              `[sunmiAdapter] printImage failed (pixelWidth=${pixelWidth}, sourceWidth=${sourceWidth}); printing text only`,
              err,
            );
          }
        }
      }

      if (receipt.fulfillmentBanner) {
        const banner = receipt.fulfillmentBanner;
        await printBase64Image(banner.iconBase64, banner.pixelWidth, 'fulfillment-banner');
        try {
          await withTimeout(
            SunmiPrinterLibrary.setTextStyle('bold', true),
            PRINTER_CALL_TIMEOUT_MS,
            'setTextStyle(bold,on)',
          );
          await withTimeout(
            SunmiPrinterLibrary.setFontSize(28),
            PRINTER_CALL_TIMEOUT_MS,
            'setFontSize(28)',
          );
          await withTimeout(
            SunmiPrinterLibrary.printText(`${banner.label}\n`),
            PRINTER_CALL_TIMEOUT_MS,
            'printText-fulfillment-banner',
          );
        } finally {
          await withTimeout(
            SunmiPrinterLibrary.setDefaultFontSize(),
            PRINTER_CALL_TIMEOUT_MS,
            'setDefaultFontSize',
          ).catch(() => undefined);
          await withTimeout(
            SunmiPrinterLibrary.setTextStyle('bold', false),
            PRINTER_CALL_TIMEOUT_MS,
            'setTextStyle(bold,off)',
          ).catch(() => undefined);
        }
        await withTimeout(
          SunmiPrinterLibrary.lineWrap(1),
          PRINTER_CALL_TIMEOUT_MS,
          'lineWrap-after-fulfillment-banner',
        );
        await withTimeout(
          SunmiPrinterLibrary.setAlignment('left'),
          PRINTER_CALL_TIMEOUT_MS,
          'setAlignment(left)-after-fulfillment-banner',
        );
      }

      await withTimeout(
        SunmiPrinterLibrary.setAlignment('left'),
        PRINTER_CALL_TIMEOUT_MS,
        'setAlignment(left)-before-lines',
      );
      await withTimeout(
        SunmiPrinterLibrary.setFontSize(RECEIPT_BASE_FONT_SIZE),
        PRINTER_CALL_TIMEOUT_MS,
        `setFontSize(${RECEIPT_BASE_FONT_SIZE})-receipt-base`,
      );

      // Index QRs by the line they should appear after.
      const qrsByLine = new Map<number, NonNullable<Receipt['qrCodes']>[number][]>();
      for (const qr of receipt.qrCodes ?? []) {
        const list = qrsByLine.get(qr.afterLineIndex) ?? [];
        list.push(qr);
        qrsByLine.set(qr.afterLineIndex, list);
      }

      for (const [index, line] of receipt.lines.entries()) {
        const style = receipt.lineStyles?.[index];
        if (style?.bold) {
          await withTimeout(
            SunmiPrinterLibrary.setTextStyle('bold', true),
            PRINTER_CALL_TIMEOUT_MS,
            'setTextStyle(line-bold,on)',
          );
        }
        if (style?.fontSize) {
          await withTimeout(
            SunmiPrinterLibrary.setFontSize(style.fontSize),
            PRINTER_CALL_TIMEOUT_MS,
            `setFontSize(${style.fontSize})`,
          );
        }

        await withTimeout(SunmiPrinterLibrary.printText(`${line}\n`), PRINTER_CALL_TIMEOUT_MS, 'printText');

        if (style?.fontSize) {
          await withTimeout(
            SunmiPrinterLibrary.setDefaultFontSize(),
            PRINTER_CALL_TIMEOUT_MS,
            'setDefaultFontSize-after-line',
          ).catch(() => undefined);
          await withTimeout(
            SunmiPrinterLibrary.setFontSize(RECEIPT_BASE_FONT_SIZE),
            PRINTER_CALL_TIMEOUT_MS,
            `setFontSize(${RECEIPT_BASE_FONT_SIZE})-after-line`,
          ).catch(() => undefined);
        }
        if (style?.bold) {
          await withTimeout(
            SunmiPrinterLibrary.setTextStyle('bold', false),
            PRINTER_CALL_TIMEOUT_MS,
            'setTextStyle(line-bold,off)',
          ).catch(() => undefined);
        }

        const qrs = qrsByLine.get(index);
        if (qrs) {
          for (const qr of qrs) {
            await printQrBlock(qr);
          }
        }
      }

      await withTimeout(SunmiPrinterLibrary.lineWrap(1), PRINTER_CALL_TIMEOUT_MS, 'lineWrap');
      await withTimeout(
        SunmiPrinterLibrary.setDefaultFontSize(),
        PRINTER_CALL_TIMEOUT_MS,
        'setDefaultFontSize-after-receipt',
      ).catch(() => undefined);
    } catch (err) {
      console.warn(
        `[sunmiAdapter] print failed, falling back to preview: ${formatPrinterError(err)}`,
      );
      printPreviewBus.emit(receipt);
    }
  },
};
