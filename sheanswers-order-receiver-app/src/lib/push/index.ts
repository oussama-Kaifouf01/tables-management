import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { registerDeviceToken, unregisterDeviceToken } from '../api/pushTokens';
import { useAuthStore } from '../store/authStore';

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
  if (status !== 'granted') {
    console.warn('[push] Permission denied');
    return null;
  }

  const projectId =
    (Constants.expoConfig as any)?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;

  let tokenResp;
  try {
    tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
  } catch (err) {
    console.warn('[push] getExpoPushTokenAsync failed', err);
    return null;
  }

  const token = tokenResp.data;
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';

  try {
    const { documentId } = await registerDeviceToken({
      token,
      platform,
      deviceName: Device.deviceName ?? `${Device.brand ?? ''} ${Device.modelName ?? ''}`.trim(),
    });
    useAuthStore.getState().setPushTokenDocumentId(documentId);
  } catch (err) {
    console.warn('[push] backend registration failed', err);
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
