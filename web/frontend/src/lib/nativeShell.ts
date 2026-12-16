type NativePlatform = 'android' | 'ios' | 'electron'

type NativeShellWindow = Window & {
  __ORDEVO_NATIVE__?: {
    platform: NativePlatform
    deviceId: string
    version: number
    printEscPos?: (host: string, port: number, data: string, cut?: boolean) => Promise<{ ok: boolean }>
    discoverPrinters?: () => Promise<Array<{ host: string; port: number; protocol: string; macAddress: string | null }>>
    printBuiltinBitmap?: (data: string, width: number) => Promise<{ ok: boolean }>
  }
  ReactNativeWebView?: {
    postMessage(message: string): void
  }
}

function nativeWindow(): NativeShellWindow {
  return window as NativeShellWindow
}

export function getNativeShell() {
  return nativeWindow().__ORDEVO_NATIVE__ ?? null
}

export function sendCredentialsToNative(payload: { jwt: string; user: unknown; device: unknown }): void {
  nativeWindow().ReactNativeWebView?.postMessage(JSON.stringify({ type: 'ordevo:credentials', payload }))
}

export function clearNativeCredentials(): void {
  nativeWindow().ReactNativeWebView?.postMessage(JSON.stringify({ type: 'ordevo:logout' }))
}

export function getNativePrinterBridge() {
  return nativeWindow().__ORDEVO_NATIVE__
}
