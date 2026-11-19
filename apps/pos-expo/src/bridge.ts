import type { NativeCredentials } from './nativeCredentials'

export type WebMessage =
  | { type: 'ordevo:credentials'; payload: NativeCredentials }
  | { type: 'ordevo:logout' }
  | { type: 'ordevo:bridge-ready' }

export function parseWebMessage(value: string): WebMessage | null {
  try {
    const message = JSON.parse(value)
    if (!message || typeof message.type !== 'string') return null
    if (message.type === 'ordevo:logout' || message.type === 'ordevo:bridge-ready') return message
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
      window.__ORDEVO_NATIVE__ = {
        platform: ${JSON.stringify(platform)},
        deviceId: ${JSON.stringify(deviceId)},
        version: 1
      };
      localStorage.setItem('ordevo_pos_device_id', ${JSON.stringify(deviceId)});
      ${credentialScript}
      window.dispatchEvent(new CustomEvent('ordevo:native-ready', { detail: window.__ORDEVO_NATIVE__ }));
    })();
    true;
  `
}
