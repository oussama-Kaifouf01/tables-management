import { apiFetch } from './client';
import type { Booking } from '../../types/booking';

interface BookingsResponse {
  data: Booking[];
  meta?: { pagination?: { total: number } };
}

interface ListBookingsParams {
  restaurantId: string;
  fromDate?: string; // YYYY-MM-DD
  includeCanceled?: boolean;
  includeNoShow?: boolean;
  pageSize?: number;
  includeActiveBeforeFromDate?: boolean;
}

const ACTIVE_ORDER_STATUSES = ['request', 'approved', 'arrived', 'in_delivery'] as const;

function applyDateFilter(
  query: Record<string, string | number | boolean | undefined>,
  params: ListBookingsParams,
) {
  if (!params.fromDate) return;

  if (!params.includeActiveBeforeFromDate) {
    query['filters[date][$gte]'] = params.fromDate;
    return;
  }

  query['filters[$or][0][date][$gte]'] = params.fromDate;
  ACTIVE_ORDER_STATUSES.forEach((status, index) => {
    query[`filters[$or][1][status][$in][${index}]`] = status;
  });
}

function uniqueBookings(bookings: Booking[]): Booking[] {
  const seen = new Set<string>();
  return bookings.filter((booking) => {
    if (seen.has(booking.documentId)) return false;
    seen.add(booking.documentId);
    return true;
  });
}

export async function listBookings(params: ListBookingsParams): Promise<Booking[]> {
  const query: Record<string, string | number | boolean | undefined> = {
    'filters[restaurant][documentId][$eq]': params.restaurantId,
    'populate[guest]': 'true',
    'populate[bookingTables][populate][table]': 'true',
    'populate[preOrderItems][populate][menuItem]': 'true',
    sort: 'createdAt:desc',
    'pagination[pageSize]': params.pageSize ?? 100,
  };

  const excludedStatuses: string[] = [];
  if (!params.includeCanceled) excludedStatuses.push('canceled');
  if (!params.includeNoShow) excludedStatuses.push('no_show');
  excludedStatuses.forEach((status, index) => {
    query[`filters[status][$notIn][${index}]`] = status;
  });

  applyDateFilter(query, params);

  const res = await apiFetch<BookingsResponse>('/api/bookings', { query });
  return res.data ?? [];
}

export async function listOrders(params: ListBookingsParams): Promise<Booking[]> {
  const query: Record<string, string | number | boolean | undefined> = {
    'filters[restaurant][documentId][$eq]': params.restaurantId,
    'populate[guest]': 'true',
    'populate[preOrderItems][populate][menuItem]': 'true',
    sort: 'createdAt:desc',
    'pagination[pageSize]': params.pageSize ?? 100,
  };

  const excludedStatuses: string[] = [];
  if (!params.includeCanceled) excludedStatuses.push('canceled');
  if (!params.includeNoShow) excludedStatuses.push('no_show');
  excludedStatuses.forEach((status, index) => {
    query[`filters[status][$notIn][${index}]`] = status;
  });

  applyDateFilter(query, params);

  const res = await apiFetch<BookingsResponse>('/api/customer-orders', { query });
  const customerOrders = res.data ?? [];

  const legacyOrders = await listBookings({
    ...params,
    includeActiveBeforeFromDate: true,
  })
    .then((bookings) => bookings.filter((booking) => booking.source === 'collection' || booking.metadata?.bookingKind === 'order'))
    .catch(() => []);

  return uniqueBookings([...customerOrders, ...legacyOrders]);
}

export async function getBooking(documentId: string): Promise<Booking> {
  const query = {
    'populate[guest]': 'true',
    'populate[bookingTables][populate][table]': 'true',
    'populate[preOrderItems][populate][menuItem]': 'true',
  };

  try {
    const res = await apiFetch<{ data: Booking }>(`/api/bookings/${documentId}`, { query });
    return res.data;
  } catch (err) {
    const res = await apiFetch<{ data: Booking }>(`/api/customer-orders/${documentId}`, {
      query: {
        'populate[guest]': 'true',
        'populate[preOrderItems][populate][menuItem]': 'true',
      },
    });
    return res.data;
  }
}

export async function markSeen(documentId: string): Promise<void> {
  try {
    await apiFetch(`/api/bookings/${documentId}`, {
      method: 'PUT',
      body: { data: { seenByRestaurant: true } },
    });
  } catch {
    await apiFetch(`/api/customer-orders/${documentId}`, {
      method: 'PUT',
      body: { data: { seenByRestaurant: true } },
    });
  }
}

export async function updateStatus(
  documentId: string,
  status: string,
  extra?: { estimatedReadyMinutes?: number; date?: string; time?: string },
  resource: 'booking' | 'order' = 'booking',
): Promise<void> {
  const data: Record<string, unknown> = { status };
  if (extra?.estimatedReadyMinutes != null) {
    data.estimatedReadyMinutes = extra.estimatedReadyMinutes;
  }
  if (extra?.date) {
    data.date = extra.date;
  }
  if (extra?.time) {
    data.time = extra.time;
  }
  await apiFetch(resource === 'order' ? `/api/customer-orders/${documentId}` : `/api/bookings/${documentId}`, {
    method: 'PUT',
    body: { data },
  });
}
