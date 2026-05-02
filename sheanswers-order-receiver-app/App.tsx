import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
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
import { getThemeColors } from './src/theme/tokens';

if (__DEV__) {
  const printer = require('./src/lib/printer');
  const SunmiPrinterLibrary = require('@mitsuharu/react-native-sunmi-printer-library');
  // @ts-ignore
  global.printer = printer;
  // @ts-ignore
  global.SunmiPrinterLibrary = SunmiPrinterLibrary;
}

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

installCrashReporter();

function PushBootstrapper() {
  usePushNotificationHandlers();
  useBookingsRealtime();
  const isAuthed = useAuthStore((s) => !!s.token && !!s.restaurantId);

  useEffect(() => {
    if (isAuthed) {
      void registerForPushNotifications();
    }
  }, [isAuthed]);

  return null;
}

export default function App() {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const colors = getThemeColors(themeMode);
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded) {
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
