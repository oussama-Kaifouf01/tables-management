import { apiFetch } from './client';
import type { RestaurantSummary } from '../../types/booking';

interface RestaurantsMeResponse {
  data: RestaurantSummary[];
}

export async function getMyRestaurant(): Promise<RestaurantSummary | null> {
  const res = await apiFetch<RestaurantsMeResponse>('/api/restaurants/me');
  const list = res.data ?? [];
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.find((r) => r.onboardingCompleted) ?? list[list.length - 1];
}

export async function updateRestaurant(
  documentId: string,
  data: Partial<RestaurantSummary>,
): Promise<RestaurantSummary> {
  const res = await apiFetch<{ data: RestaurantSummary }>(`/api/restaurants/${documentId}`, {
    method: 'PUT',
    body: { data },
  });
  return res.data;
}
