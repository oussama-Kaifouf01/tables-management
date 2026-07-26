import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  BookingDetail: { documentId: string };
  SettingsLanguageAppearance: undefined;
  SettingsOpeningTab: undefined;
  SettingsPrinting: undefined;
  SettingsAlerts: undefined;
  SettingsPolling: undefined;
  SettingsPerformance: undefined;
  SettingsDiagnostics: undefined;
  SettingsServer: undefined;
  SettingsPrinter: undefined;
};

export type TabParamList = {
  Bookings: undefined;
  Orders: undefined;
  Customers: { guestKey?: string } | undefined;
  Settings: undefined;
};
