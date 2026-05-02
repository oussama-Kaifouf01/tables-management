import { useQuery } from '@tanstack/react-query';
import { listBookings, listOrders } from '../api/bookings';
import { buildGuestProfiles } from '../customers';
import { useAuthStore } from '../store/authStore';

export function useCustomerProfiles() {
  const restaurantId = useAuthStore((s) => s.restaurantId);

  return useQuery({
    queryKey: ['customers', restaurantId],
    queryFn: async () => {
      const [bookings, orders] = await Promise.all([
        listBookings({
          restaurantId: restaurantId!,
          includeCanceled: true,
          includeNoShow: true,
          pageSize: 250,
        }),
        listOrders({
          restaurantId: restaurantId!,
          includeCanceled: true,
          includeNoShow: true,
          pageSize: 250,
        }),
      ]);
      return [...bookings, ...orders];
    },
    enabled: !!restaurantId,
    staleTime: 30_000,
    select: (bookings) => {
      const profileMap = buildGuestProfiles(bookings);
      const profiles = Array.from(profileMap.values()).sort((a, b) => a.name.localeCompare(b.name));
      return { bookings, profileMap, profiles };
    },
  });
}
