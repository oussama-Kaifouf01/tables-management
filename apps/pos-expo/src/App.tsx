import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import * as NavigationBar from 'expo-navigation-bar'
import { Platform, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { bootstrapScript, parseWebMessage } from './bridge'
import { clearCredentials, getDeviceId, loadCredentials, saveCredentials, type NativeCredentials } from './nativeCredentials'
import { discoverPrinters, printRaster } from './nativePrinter'
import { printBuiltinBitmap } from './nativeSunmi'

const POS_URL = String(Constants.expoConfig?.extra?.posUrl ?? 'https://app.sheanswers.com/terminal.html')
const POS_ORIGIN = new URL(POS_URL).origin

function isAllowedPosUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.origin === POS_ORIGIN
  } catch {
    return false
  }
}

const italianCopy: Record<string, string> = {
  'Starting Ordevo POS…': 'Avvio di Ordevo POS…',
  'POS is unavailable': 'POS non disponibile',
  'Check this device’s connection. Saved offline data remains on the terminal.': 'Controlla la connessione del dispositivo. I dati salvati offline restano sul terminale.',
  'Try again': 'Riprova',
}
function localize(text: string) {
  const language = Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0]
  return language === 'it' ? italianCopy[text] ?? text : text
}
export default function App() {
  const NativeWebView = WebView as any
  const webView = useRef<any>(null)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<NativeCredentials | null>(null)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    Promise.all([getDeviceId(), loadCredentials()]).then(([id, saved]) => {
      setDeviceId(id)
      setCredentials(saved)
    })
    void Notifications.requestPermissionsAsync()
    if (Platform.OS === 'android') {
      NavigationBar.setStyle('dark')
      void NavigationBar.setVisibilityAsync('visible')
    }
  }, [])

  const injectedJavaScriptBeforeContentLoaded = useMemo(
    () => deviceId ? bootstrapScript(deviceId, Platform.OS === 'ios' ? 'ios' : 'android', credentials) : 'true;',
    [credentials, deviceId],
  )

  const onMessage = useCallback(async (event: WebViewMessageEvent) => {
    const message = parseWebMessage(event.nativeEvent.data)
    if (!message) return
    if (message.type === 'ordevo:printer-print') {
      try {
        await printRaster(message.host, message.port, message.data, message.cut)
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, result: { ok: true } })}}));true;`)
      } catch (error) {
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, error: error instanceof Error ? error.message : String(error) })}}));true;`)
      }
      return
    }
    if (message.type === 'ordevo:printer-discover') {
      try {
        const printers = await discoverPrinters()
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, result: printers })}}));true;`)
      } catch (error) {
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, error: error instanceof Error ? error.message : String(error) })}}));true;`)
      }
      return
    }
    if (message.type === 'ordevo:printer-builtin') {
      try {
        await printBuiltinBitmap(message.data, message.width)
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, result: { ok: true } })}}));true;`)
      } catch (error) {
        webView.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('ordevo:native-response',{detail:${JSON.stringify({ requestId: message.requestId, error: error instanceof Error ? error.message : String(error) })}}));true;`)
      }
      return
    }
    if (message.type === 'ordevo:credentials') {
      await saveCredentials(message.payload)
      setCredentials(message.payload)
    } else if (message.type === 'ordevo:logout') {
      await clearCredentials()
      setCredentials(null)
    }
  }, [])

  if (!deviceId) {
    return <View style={styles.center}><Text style={styles.message}>{localize('Starting Ordevo POS…')}</Text></View>
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{localize('POS is unavailable')}</Text>
        <Text style={styles.message}>{localize('Check this device’s connection. Saved offline data remains on the terminal.')}</Text>
        <TouchableOpacity style={styles.button} onPress={() => { setLoadError(false); webView.current?.reload() }}>
          <Text style={styles.buttonText}>{localize('Try again')}</Text>
        </TouchableOpacity>
      </View>
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" hidden={Platform.OS === 'android'} />
      <NativeWebView
        ref={webView}
        source={{ uri: POS_URL }}
        injectedJavaScriptBeforeContentLoaded={injectedJavaScriptBeforeContentLoaded}
        onMessage={onMessage}
        onError={() => setLoadError(true)}
        onHttpError={(event: any) => {
          if (event.nativeEvent.statusCode >= 500) setLoadError(true)
        }}
        onShouldStartLoadWithRequest={(request: any) => isAllowedPosUrl(request.url)}
        onOpenWindow={(event: any) => {
          const targetUrl = String(event.nativeEvent?.targetUrl ?? '')
          if (isAllowedPosUrl(targetUrl)) {
            webView.current?.injectJavaScript(`window.location.assign(${JSON.stringify(targetUrl)});true;`)
          }
        }}
        setSupportMultipleWindows={false}
        scalesPageToFit={false}
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        textZoom={100}
        originWhitelist={[`${POS_ORIGIN}/*`]}
        sharedCookiesEnabled={false}
        thirdPartyCookiesEnabled={false}
        javaScriptEnabled
        domStorageEnabled
        cacheEnabled
        allowsBackForwardNavigationGestures={false}
        userAgent={`OrdevoPOS/1 Expo ${Platform.OS} ${Device.modelName ?? 'device'}`}
        style={[styles.webView, Platform.OS === 'android' && styles.androidWebView]}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#101113' },
  webView: { flex: 1, backgroundColor: '#101113' },
  androidWebView: { marginRight: 56 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32, backgroundColor: '#101113' },
  title: { color: '#f6f3ed', fontSize: 24, fontWeight: '700' },
  message: { color: '#aaa49a', fontSize: 16, textAlign: 'center', maxWidth: 520 },
  button: { marginTop: 10, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12, backgroundColor: '#d99c3f' },
  buttonText: { color: '#15120d', fontSize: 15, fontWeight: '700' },
})
