import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { apiFetch } from '../api/client';
import { useAuthStore } from '../store/authStore';

const DEVICE_ID_KEY = 'sor-sunmi-device-id-v1';

function makeDeviceId(): string {
  return `sunmi-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getSunmiDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;

  const next = makeDeviceId();
  await AsyncStorage.setItem(DEVICE_ID_KEY, next);
  return next;
}

export function getSunmiDeviceName(): string {
  return Device.deviceName ?? (`${Device.brand ?? ''} ${Device.modelName ?? ''}`.trim() || 'Unknown Sunmi device');
}

export function getSunmiAppVersion(): string | null {
  return (Constants.expoConfig as any)?.version ?? null;
}

export async function reportSunmiDiagnostic(event: {
  eventType: string;
  ok?: boolean | null;
  orderDocumentId?: string | null;
  message?: string | null;
  details?: Record<string, unknown> | null;
  pushTokenDocumentId?: string | null;
}): Promise<void> {
  if (!useAuthStore.getState().token) return;

  try {
    await apiFetch('/api/she-answers/sunmi-diagnostics/events', {
      method: 'POST',
      body: {
        eventType: event.eventType,
        ok: event.ok ?? null,
        orderDocumentId: event.orderDocumentId ?? null,
        message: event.message ?? null,
        details: {
          appState: AppState.currentState,
          ...(event.details ?? {}),
        },
        pushTokenDocumentId: event.pushTokenDocumentId ?? useAuthStore.getState().pushTokenDocumentId,
        deviceId: await getSunmiDeviceId(),
        deviceName: getSunmiDeviceName(),
        platform: Platform.OS,
        appVersion: getSunmiAppVersion(),
      },
    });
  } catch {
    // Diagnostics must not affect order delivery.
  }
}
