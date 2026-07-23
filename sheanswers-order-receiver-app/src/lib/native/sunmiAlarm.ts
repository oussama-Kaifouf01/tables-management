import { NativeModules, Platform } from 'react-native';

type SunmiAlarmModule = {
  stop?: (orderDocumentId?: string | null) => void;
};

const nativeModule = NativeModules.SunmiAlarm as SunmiAlarmModule | undefined;

export function stopNativeOrderAlarm(orderDocumentId?: string | null): void {
  if (Platform.OS !== 'android') return;
  try {
    nativeModule?.stop?.(orderDocumentId ?? null);
  } catch (err) {
    console.warn('[native-alarm] stop failed', err);
  }
}
