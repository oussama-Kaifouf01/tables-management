import type { NativeCredentials } from './nativeCredentials'

export type WebMessage =
  | { type: 'ordevo:credentials'; payload: NativeCredentials }
  | { type: 'ordevo:logout' }
  | { type: 'ordevo:bridge-ready' }
  | { type: 'ordevo:printer-print'; requestId: string; host: string; port: number; data: string; cut: boolean }
  | { type: 'ordevo:printer-discover'; requestId: string }
  | { type: 'ordevo:printer-builtin'; requestId: string; data: string; width: number }

export function parseWebMessage(value: string): WebMessage | null {
  try {
    const message = JSON.parse(value)
    if (!message || typeof message.type !== 'string') return null
    if (message.type === 'ordevo:logout' || message.type === 'ordevo:bridge-ready') return message
    if (message.type === 'ordevo:printer-print' && typeof message.requestId === 'string' && typeof message.host === 'string' && typeof message.data === 'string') return message
    if (message.type === 'ordevo:printer-discover' && typeof message.requestId === 'string') return message
    if (message.type === 'ordevo:printer-builtin' && typeof message.requestId === 'string' && typeof message.data === 'string' && Number.isFinite(message.width)) return message
    if (message.type === 'ordevo:credentials' && typeof message.payload?.jwt === 'string') return message
    return null
  } catch {
    return null
  }
}

function assignStorage(key: string, value: unknown): string {
  return `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(value))});`
}

export function bootstrapScript(deviceId: string, platform: 'android' | 'ios', credentials: NativeCredentials | null): string {
  const credentialScript = credentials
    ? [
        `localStorage.setItem('auth_token', ${JSON.stringify(credentials.jwt)});`,
        assignStorage('auth_user', credentials.user),
        assignStorage('ordevo_pos_device', credentials.device),
      ].join('\n')
    : ''

  return `
    (function () {
      var nativeRequests = {};
      window.__ORDEVO_NATIVE__ = {
        platform: ${JSON.stringify(platform)},
        deviceId: ${JSON.stringify(deviceId)},
        version: 2,
        printEscPos: function (host, port, data, cut) {
          var requestId = 'printer-' + Date.now() + '-' + Math.random().toString(36).slice(2);
          return new Promise(function (resolve, reject) {
            nativeRequests[requestId] = { resolve: resolve, reject: reject };
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ordevo:printer-print', requestId: requestId, host: host, port: port, data: data, cut: cut !== false }));
          });
        },
        discoverPrinters: function () {
          var requestId = 'discover-' + Date.now() + '-' + Math.random().toString(36).slice(2);
          return new Promise(function (resolve, reject) {
            nativeRequests[requestId] = { resolve: resolve, reject: reject };
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ordevo:printer-discover', requestId: requestId }));
          });
        },
        printBuiltinBitmap: function (data, width) {
          var requestId = 'builtin-' + Date.now() + '-' + Math.random().toString(36).slice(2);
          return new Promise(function (resolve, reject) {
            nativeRequests[requestId] = { resolve: resolve, reject: reject };
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ordevo:printer-builtin', requestId: requestId, data: data, width: width }));
          });
        }
      };
      window.addEventListener('ordevo:native-response', function (event) {
        var detail = event.detail || {}, pending = nativeRequests[detail.requestId];
        if (!pending) return;
        delete nativeRequests[detail.requestId];
        detail.error ? pending.reject(new Error(detail.error)) : pending.resolve(detail.result);
      });
      localStorage.setItem('ordevo_pos_device_id', ${JSON.stringify(deviceId)});
      ${credentialScript}
      window.dispatchEvent(new CustomEvent('ordevo:native-ready', { detail: window.__ORDEVO_NATIVE__ }));
    })();
    true;
  `
}
