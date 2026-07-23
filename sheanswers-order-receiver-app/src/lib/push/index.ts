import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { registerDeviceToken, unregisterDeviceToken } from '../api/pushTokens';
import { useAuthStore } from '../store/authStore';
import {
  getSunmiAppVersion,
  getSunmiDeviceId,
  getSunmiDeviceName,
  reportSunmiDiagnostic,
} from '../diagnostics/sunmiDiagnostics';

const ORDERS_NOTIFICATION_CHANNEL_ID = 'orders-alert-v2';
const ORDER_ALERT_SOUND = 'order_alert.mp3';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    console.warn('[push] Skipping registration on simulator');
    void reportSunmiDiagnostic({
      eventType: 'client_push_registration_skipped',
      ok: false,
      message: 'Push registration skipped because this is not a physical device.',
    });
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ORDERS_NOTIFICATION_CHANNEL_ID, {
      name: 'New bookings & orders',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      sound: ORDER_ALERT_SOUND,
      enableVibrate: true,
      enableLights: true,
      lightColor: '#e8a838',
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }

  void reportSunmiDiagnostic({
    eventType: 'client_push_permission',
    ok: status === 'granted',
    message: `Notification permission status: ${status}.`,
    details: { status },
  });

  if (status !== 'granted') {
    console.warn('[push] Permission denied');
    return null;
  }

  const projectId =
    (Constants.expoConfig as any)?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;

  let tokenResp;
  let nativeToken: string | null = null;
  let nativeTokenType: string | null = null;
  try {
    tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    if (Platform.OS === 'android') {
      try {
        const nativeResp = await Notifications.getDevicePushTokenAsync();
        nativeToken = typeof nativeResp.data === 'string' ? nativeResp.data : String(nativeResp.data);
        nativeTokenType = nativeResp.type;
      } catch (nativeErr) {
        console.warn('[push] getDevicePushTokenAsync failed', nativeErr);
        void reportSunmiDiagnostic({
          eventType: 'client_native_push_token_failed',
          ok: false,
          message: nativeErr instanceof Error ? nativeErr.message : String(nativeErr),
        });
      }
    }
  } catch (err) {
    console.warn('[push] getExpoPushTokenAsync failed', err);
    void reportSunmiDiagnostic({
      eventType: 'client_push_token_failed',
      ok: false,
      message: err instanceof Error ? err.message : String(err),
      details: { projectId: projectId ?? null },
    });
    return null;
  }

  const token = tokenResp.data;
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';

  try {
    const deviceId = await getSunmiDeviceId();
    const { documentId } = await registerDeviceToken({
      token,
      platform,
      deviceId,
      deviceName: getSunmiDeviceName(),
      appVersion: getSunmiAppVersion(),
      nativeToken,
      nativeTokenType,
    });
    useAuthStore.getState().setPushTokenDocumentId(documentId);
    void reportSunmiDiagnostic({
      eventType: 'client_push_token_registered',
      ok: true,
      pushTokenDocumentId: documentId,
      message: 'Expo push token registered with backend.',
    });
  } catch (err) {
    console.warn('[push] backend registration failed', err);
    void reportSunmiDiagnostic({
      eventType: 'client_push_backend_registration_failed',
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    });
  }

  return token;
}

export async function unregisterCurrentDevice(): Promise<void> {
  const id = useAuthStore.getState().pushTokenDocumentId;
  if (!id) return;
  try {
    await unregisterDeviceToken(id);
  } catch (err) {
    console.warn('[push] unregister failed', err);
  }
  useAuthStore.getState().setPushTokenDocumentId(null);
}
