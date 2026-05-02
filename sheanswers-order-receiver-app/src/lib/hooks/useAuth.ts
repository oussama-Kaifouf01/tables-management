import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { login as apiLogin } from '../api/auth';
import { getMyRestaurant } from '../api/restaurants';
import { useAuthStore } from '../store/authStore';
import { registerForPushNotifications, unregisterCurrentDevice } from '../push';
import { buildTicketLogoUrl } from '../api/client';

export function useLogin() {
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login(identifier: string, password: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiLogin({ identifier, password });
      useAuthStore.getState().setSession({ token: res.jwt, user: res.user });

      const restaurant = await getMyRestaurant();
      if (!restaurant) {
        throw new Error('Your account has no restaurant. Complete onboarding on the web app first.');
      }
      useAuthStore.getState().setRestaurant({
        id: restaurant.documentId,
        name: restaurant.name,
        currency: restaurant.currency,
        ticketLogoUrl: restaurant.ticketLogo ? buildTicketLogoUrl(restaurant.documentId) : null,
      });

      // Register push token (best-effort — failure should not block login)
      void registerForPushNotifications();
    } catch (err: any) {
      const message = err?.message || 'Login failed';
      setError(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  }

  return { login, isLoading, error };
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await unregisterCurrentDevice();
    useAuthStore.getState().clear();
    qc.clear();
  };
}
