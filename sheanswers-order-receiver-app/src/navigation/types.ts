import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  BookingDetail: { documentId: string };
};

export type TabParamList = {
  Bookings: undefined;
  Orders: undefined;
  Customers: { guestKey?: string } | undefined;
  Settings: undefined;
};
