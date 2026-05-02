import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser } from '../../types/booking';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantCurrency: string | null;
  ticketLogoUrl: string | null;
  pushTokenDocumentId: string | null;
  setSession: (s: { token: string; user: AuthUser }) => void;
  setRestaurant: (r: { id: string; name: string; currency?: string | null; ticketLogoUrl?: string | null } | null) => void;
  setRestaurantCurrency: (currency: string | null | undefined) => void;
  setTicketLogoUrl: (url: string | null) => void;
  setPushTokenDocumentId: (id: string | null) => void;
  clear: () => void;
}

function normalizeCurrency(currency: string | null | undefined): string | null {
  const trimmed = currency?.trim();
  return trimmed ? trimmed.toUpperCase() : null;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      restaurantId: null,
      restaurantName: null,
      restaurantCurrency: null,
      ticketLogoUrl: null,
      pushTokenDocumentId: null,
      setSession: ({ token, user }) => set({ token, user }),
      setRestaurant: (r) =>
        set({
          restaurantId: r?.id ?? null,
          restaurantName: r?.name ?? null,
          restaurantCurrency: normalizeCurrency(r?.currency),
          ticketLogoUrl: r?.ticketLogoUrl ?? null,
        }),
      setRestaurantCurrency: (currency) => set({ restaurantCurrency: normalizeCurrency(currency) }),
      setTicketLogoUrl: (url) => set({ ticketLogoUrl: url }),
      setPushTokenDocumentId: (id) => set({ pushTokenDocumentId: id }),
      clear: () =>
        set({
          token: null,
          user: null,
          restaurantId: null,
          restaurantName: null,
          restaurantCurrency: null,
          ticketLogoUrl: null,
          pushTokenDocumentId: null,
        }),
    }),
    {
      name: 'sor-auth',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        token: s.token,
        user: s.user,
        restaurantId: s.restaurantId,
        restaurantName: s.restaurantName,
        restaurantCurrency: s.restaurantCurrency,
        ticketLogoUrl: s.ticketLogoUrl,
        pushTokenDocumentId: s.pushTokenDocumentId,
      }),
    },
  ),
);
