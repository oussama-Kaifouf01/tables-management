import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupportedLanguage } from '../i18n';

export type PollInterval = 15 | 30 | 60;
export type ThemeMode = 'dark' | 'light';
export type OrderQueueFilter = 'all' | 'now' | 'scheduled';
export type MainOpeningTab = 'Bookings' | 'Orders' | 'Customers' | 'Settings';

interface SettingsState {
  autoPrintBookings: boolean;
  autoPrintOrders: boolean;
  printEstimatedReadyTime: boolean;
  soundOn: boolean;
  vibrateOn: boolean;
  pollIntervalSec: PollInterval;
  themeMode: ThemeMode;
  language: SupportedLanguage | null; // null = follow device locale
  mainOpeningTab: MainOpeningTab;
  orderQueueFilter: OrderQueueFilter;
  lastSeenAt: string | null; // ISO timestamp of the latest createdAt we've already alerted on
  collectionOrderAlertPhaseById: Record<string, 'future' | 'now'>;
  set: <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      autoPrintBookings: true,
      autoPrintOrders: true,
      printEstimatedReadyTime: true,
      soundOn: true,
      vibrateOn: true,
      pollIntervalSec: 30,
      themeMode: 'dark',
      language: null,
      mainOpeningTab: 'Bookings',
      orderQueueFilter: 'now',
      lastSeenAt: null,
      collectionOrderAlertPhaseById: {},
      set: (key, value) => set({ [key]: value } as Partial<SettingsState>),
    }),
    {
      name: 'sor-settings',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
