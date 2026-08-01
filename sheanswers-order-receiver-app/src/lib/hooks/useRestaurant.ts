import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMyRestaurant, updateRestaurant } from '../api/restaurants';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { buildTicketLogoUrl } from '../api/client';

export function useMyRestaurant() {
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const isAuthenticated = useAuthStore((s) => !!s.token && !!s.restaurantId);

  const query = useQuery({
    queryKey: ['my-restaurant'],
    queryFn: getMyRestaurant,
    enabled: isAuthenticated,
    staleTime: 5_000,
    refetchInterval: isAuthenticated ? pollIntervalSec * 1000 : false,
    refetchIntervalInBackground: false,
  });

  // Keep printer-facing restaurant settings in authStore so mutations and
  // alerts can use them outside React render paths.
  const hasLogo = !!query.data?.ticketLogo;
  const documentId = query.data?.documentId ?? null;
  const currency = query.data?.currency ?? null;
  useEffect(() => {
    const resolved = hasLogo ? buildTicketLogoUrl(documentId) : null;
    if (useAuthStore.getState().ticketLogoUrl !== resolved) {
      useAuthStore.getState().setTicketLogoUrl(resolved);
    }
    const normalizedCurrency = currency?.trim().toUpperCase() || null;
    if (useAuthStore.getState().restaurantCurrency !== normalizedCurrency) {
      useAuthStore.getState().setRestaurantCurrency(currency);
    }
  }, [hasLogo, documentId, currency]);

  return query;
}

export function useUpdateRestaurant() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({
      documentId,
      ...data
    }: {
      documentId: string;
      acceptAsapOrders?: boolean;
      asapAvailabilityMode?: 'schedule' | 'manual_on' | 'manual_off';
      asapManualUntil?: string | null;
    }) => updateRestaurant(documentId, data),
    onSuccess: (restaurant) => {
      qc.setQueryData(['my-restaurant'], restaurant);
      void qc.invalidateQueries({ queryKey: ['my-restaurant'] });
    },
  });
}
