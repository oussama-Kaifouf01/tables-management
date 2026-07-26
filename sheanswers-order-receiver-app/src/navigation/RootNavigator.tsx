import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { setCrashReporterRoute } from '../lib/diagnostics/crashReporter';
import { LoginScreen } from '../screens/LoginScreen';
import { RequestDetailScreen } from '../screens/RequestDetailScreen';
import {
  SettingsAlertsScreen,
  SettingsDiagnosticsScreen,
  SettingsLanguageAppearanceScreen,
  SettingsOpeningTabScreen,
  SettingsPerformanceScreen,
  SettingsPollingScreen,
  SettingsPrinterScreen,
  SettingsPrintingScreen,
  SettingsServerScreen,
} from '../screens/SettingsScreen';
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
          <Stack.Screen
            name="SettingsLanguageAppearance"
            component={SettingsLanguageAppearanceScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsOpeningTab"
            component={SettingsOpeningTabScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsPrinting"
            component={SettingsPrintingScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsAlerts"
            component={SettingsAlertsScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsPolling"
            component={SettingsPollingScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsPerformance"
            component={SettingsPerformanceScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsDiagnostics"
            component={SettingsDiagnosticsScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsServer"
            component={SettingsServerScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="SettingsPrinter"
            component={SettingsPrinterScreen}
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
