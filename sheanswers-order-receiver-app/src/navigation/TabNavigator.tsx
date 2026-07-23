import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CalendarClock, ShoppingBag, Users, Settings as SettingsIcon } from 'lucide-react-native';
import { BookingsScreen } from '../screens/BookingsScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { CustomersScreen } from '../screens/CustomersScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { colors, fonts } from '../theme/tokens';
import { useSettingsStore } from '../lib/store/settingsStore';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const BASE_TAB_HEIGHT = 56;

export function TabNavigator() {
  const { t } = useTranslation();
  const mainOpeningTab = useSettingsStore((s) => s.mainOpeningTab);
  const [settingsHydrated, setSettingsHydrated] = useState(() => useSettingsStore.persist.hasHydrated());
  // On Android with edgeToEdgeEnabled the gesture/3-button bar overlaps the tab bar.
  // We add bottom inset (with a small min so the tap targets stay comfortable
  // even on devices that report 0).
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  useEffect(() => {
    if (settingsHydrated) return;
    return useSettingsStore.persist.onFinishHydration(() => setSettingsHydrated(true));
  }, [settingsHydrated]);

  if (!settingsHydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.base }}>
        <ActivityIndicator color={colors.accent.amber} />
      </View>
    );
  }

  return (
    <Tab.Navigator
      initialRouteName={mainOpeningTab}
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarStyle: {
          backgroundColor: colors.bg.surface,
          borderTopColor: colors.border.subtle,
          borderTopWidth: 1,
          height: BASE_TAB_HEIGHT + bottomInset + 8,
          paddingBottom: bottomInset,
          paddingTop: 8,
          paddingHorizontal: 10,
        },
        tabBarActiveTintColor: colors.accent.amber,
        tabBarInactiveTintColor: colors.text.muted,
        tabBarLabelStyle: { fontFamily: fonts.bodySemiBold, fontSize: 11 },
        tabBarItemStyle: {
          borderRadius: 14,
          marginHorizontal: 4,
        },
      }}
    >
      <Tab.Screen
        name="Bookings"
        component={BookingsScreen}
        options={{
          tabBarLabel: t('tabs.bookings'),
          tabBarIcon: ({ color, size }) => <CalendarClock color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Orders"
        component={OrdersScreen}
        options={{
          tabBarLabel: t('tabs.orders'),
          tabBarIcon: ({ color, size }) => <ShoppingBag color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Customers"
        component={CustomersScreen}
        options={{
          tabBarLabel: t('tabs.customers'),
          tabBarIcon: ({ color, size }) => <Users color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          tabBarLabel: t('tabs.settings'),
          tabBarIcon: ({ color, size }) => <SettingsIcon color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}
