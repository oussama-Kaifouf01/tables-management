import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { setCrashReporterRoute } from '../lib/diagnostics/crashReporter';
import { LoginScreen } from '../screens/LoginScreen';
import { RequestDetailScreen } from '../screens/RequestDetailScreen';
import { TabNavigator } from './TabNavigator';
import { useSettingsStore } from '../lib/store/settingsStore';
import { getThemeColors } from '../theme/tokens';
import { useAuthStore } from '../lib/store/authStore';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function RootNavigator() {
  const isAuthed = useAuthStore((s) => !!s.token && !!s.restaurantId);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const colors = getThemeColors(themeMode);
  const navTheme = {
    ...DefaultTheme,
    dark: themeMode === 'dark',
    colors: {
      ...DefaultTheme.colors,
      background: colors.bg.base,
      card: colors.bg.surface,
      border: colors.border.subtle,
      text: colors.text.primary,
      primary: colors.accent.amber,
      notification: colors.accent.amber,
    },
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      onReady={() => setCrashReporterRoute(navigationRef.getCurrentRoute()?.name)}
      onStateChange={() => setCrashReporterRoute(navigationRef.getCurrentRoute()?.name)}
    >
      {isAuthed ? (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Tabs" component={TabNavigator} />
          <Stack.Screen
            name="BookingDetail"
            component={RequestDetailScreen}
            options={{ animation: 'slide_from_right' }}
          />
        </Stack.Navigator>
      ) : (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Tabs" component={LoginScreen} />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
