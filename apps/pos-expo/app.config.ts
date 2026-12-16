import type { ExpoConfig, ConfigContext } from 'expo/config'

const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? '5794cd14-d2b4-4256-aaa0-e270fb30b5d9'

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Ordevo POS',
  slug: 'ordevo-pos',
  version: '1.0.0',
  orientation: 'landscape',
  userInterfaceStyle: 'automatic',
  scheme: 'ordevo-pos',
  runtimeVersion: { policy: 'appVersion' },
  updates: {
    ...(projectId ? { url: `https://u.expo.dev/${projectId}` } : {}),
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  plugins: [
    'expo-camera',
    'expo-notifications',
  ],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.sheanswers.ordevo.pos',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSBluetoothAlwaysUsageDescription: 'Ordevo POS uses Bluetooth to connect to receipt printers and supported peripherals.',
      NFCReaderUsageDescription: 'Ordevo POS uses NFC for supported restaurant payment and identification peripherals.',
    },
  },
  android: {
    package: 'com.sheanswers.ordevo.pos',
    permissions: [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.CHANGE_WIFI_STATE',
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.VIBRATE',
      'android.permission.WAKE_LOCK',
      'android.permission.BLUETOOTH_CONNECT',
      'android.permission.BLUETOOTH_SCAN',
      'android.permission.NFC',
    ],
  },
  extra: {
    posUrl: process.env.EXPO_PUBLIC_POS_URL ?? 'https://app.sheanswers.com/terminal.html',
    eas: projectId ? { projectId } : undefined,
  },
})
