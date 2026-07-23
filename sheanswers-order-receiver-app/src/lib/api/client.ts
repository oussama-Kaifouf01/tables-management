import { useAuthStore } from '../store/authStore';
import { recordFetchProfile } from '../diagnostics/performanceProfiler';

const DEFAULT_API_URL = 'https://api.sheanswers.com';
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).trim().replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 20_000;

export function getApiUrl(): string {
  return API_URL;
}

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  try {
    return `${getApiUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
  } catch {
    return null;
  }
}

/**
 * Build the URL for the printer-ready ticket logo.
 *
 * The backend endpoint `/api/restaurants/:documentId/ticket-logo` flattens the
 * source PNG against a white background (so transparency doesn't print as
 * black) and resizes to ≤384px wide before returning a JPEG. We use this
 * instead of the raw media URL so thermal printers get a clean bitmap.
 */
export function buildTicketLogoUrl(restaurantDocumentId: string | null | undefined): string | null {
  if (!restaurantDocumentId) return null;
  try {
    return `${getApiUrl()}/api/restaurants/${restaurantDocumentId}/ticket-logo`;
  } catch {
    return null;
  }
}

export function getBookingsWsUrl(
  token: string,
  device?: { deviceId?: string; deviceName?: string; platform?: string; appVersion?: string | null },
): string {
  const url = new URL(getApiUrl());
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/api/bookings/ws';
  url.search = '';
  url.searchParams.set('token', token);
  if (device?.deviceId) url.searchParams.set('deviceId', device.deviceId);
  if (device?.deviceName) url.searchParams.set('deviceName', device.deviceName);
  if (device?.platform) url.searchParams.set('platform', device.platform);
  if (device?.appVersion) url.searchParams.set('appVersion', device.appVersion);
  return url.toString();
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  noAuth?: boolean;
  query?: Record<string, string | number | boolean | undefined>;
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export async function apiFetch<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = `${getApiUrl()}${path}${opts.query ? buildQueryString(opts.query) : ''}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(opts.headers ?? {}),
  };

  if (!opts.noAuth) {
    const token = useAuthStore.getState().token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const startedAt = Date.now();
  const method = opts.method ?? 'GET';
  let statusCode: number | null = null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    statusCode = res.status;

    if (!res.ok) {
      let message = `${res.status} ${res.statusText}`;
      try {
        const err = await res.json();
        message = err?.error?.message || err?.message || message;
      } catch {
        // ignore
      }

      recordFetchProfile({
        method,
        path,
        durationMs: Date.now() - startedAt,
        statusCode,
        ok: false,
      });
      throw new Error(message);
    }

    recordFetchProfile({
      method,
      path,
      durationMs: Date.now() - startedAt,
      statusCode,
      ok: true,
    });

    // Some endpoints (DELETE) may return empty body
    const text = await res.text();
    if (!text) return {} as T;
    return JSON.parse(text) as T;
  } catch (error) {
    if (statusCode == null) {
      recordFetchProfile({
        method,
        path,
        durationMs: Date.now() - startedAt,
        statusCode: null,
        ok: false,
      });
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Request timed out. Please check the connection and try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
