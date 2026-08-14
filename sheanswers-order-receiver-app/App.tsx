import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, InteractionManager, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,  
} from '@expo-google-fonts/plus-jakarta-sans';
import { RootNavigator } from './src/navigation/RootNavigator';
import { CrashBoundary } from './src/components/CrashBoundary';
import { ReceiptPreview } from './src/components/ReceiptPreview';
import { installCrashReporter } from './src/lib/diagnostics/crashReporter';
import { usePushNotificationHandlers } from './src/lib/push/handlers';
import { useBookingsRealtime } from './src/lib/realtime/useBookingsRealtime';
import { useAuthStore } from './src/lib/store/authStore';
import { useSettingsStore } from './src/lib/store/settingsStore';
import { registerForPushNotifications } from './src/lib/push';
import { reportSunmiDiagnostic } from './src/lib/diagnostics/sunmiDiagnostics';
import { getThemeColors } from './src/theme/tokens';
import { initI18n, applyRTL } from './src/lib/i18n';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      gcTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Defer non-essential startup work until after the first frame so the initial
// render and first user interaction (especially the soft keyboard popup on
// low-end Android) don't fight with AsyncStorage/native-module init on the JS
// thread.
InteractionManager.runAfterInteractions(() => {
  installCrashReporter();

  if (__DEV__) {
    // Lazy-require dev debug helpers so the SunmiPrinter native module isn't
    // pulled in during the cold start.
    const printer = require('./src/lib/printer');
    const SunmiPrinterLibrary = require('@mitsuharu/react-native-sunmi-printer-library');
    // @ts-ignore
    global.printer = printer;
    // @ts-ignore
    global.SunmiPrinterLibrary = SunmiPrinterLibrary;
  }
});

function PushBootstrapper() {
  usePushNotificationHandlers();
  useBookingsRealtime();
  const isAuthed = useAuthStore((s) => !!s.token && !!s.restaurantId);

  useEffect(() => {
    if (isAuthed) {
      void reportSunmiDiagnostic({
        eventType: 'client_app_ready',
        ok: true,
        message: 'Sunmi receiver authenticated and diagnostics enabled.',
      });
      void registerForPushNotifications();
    }
  }, [isAuthed]);

  useEffect(() => {
    if (!isAuthed) return;

    const reportHeartbeat = () => {
      void reportSunmiDiagnostic({
        eventType: 'client_heartbeat',
        ok: true,
        message: 'Sunmi receiver heartbeat.',
      });
    };

    reportHeartbeat();
    const interval = setInterval(reportHeartbeat, 60_000);
    const subscription = AppState.addEventListener('change', (state) => {
      void reportSunmiDiagnostic({
        eventType: 'client_app_state',
        ok: true,
        message: `App state changed to ${state}.`,
        details: { state },
      });
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [isAuthed]);

  return null;
}

export default function App() {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const language = useSettingsStore((s) => s.language);
  const colors = getThemeColors(themeMode);
  const [i18nReady, setI18nReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  useEffect(() => {
    let cancelled = false;
    initI18n(language ?? undefined).then((i18n) => {
      if (cancelled) return;
      applyRTL((i18n.language as 'en' | 'fr' | 'ar' | 'es') ?? 'en');
      setI18nReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    if (fontError) {
      console.warn('[fonts] failed to load — falling back to system font:', fontError);
    }
  }, [fontError]);

  if ((!fontsLoaded && !fontError) || !i18nReady) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.base }}>
        <ActivityIndicator color={colors.accent.amber} />
      </View>
    );
  }

  return (
    <CrashBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
            <PushBootstrapper />
            <RootNavigator />
            <ReceiptPreview />
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </CrashBoundary>
  );
}
