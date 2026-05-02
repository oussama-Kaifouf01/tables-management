import type { QueryClient } from '@tanstack/react-query';
import { recordInvalidationProfile } from '../diagnostics/performanceProfiler';

const MIN_INVALIDATE_GAP_MS = 1000;

export type BookingQueryTarget = 'all' | 'orders' | 'reservations';

const targetState = new Map<
  BookingQueryTarget,
  { lastInvalidatedAt: number; pendingTimer: ReturnType<typeof setTimeout> | null }
>();

function getState(target: BookingQueryTarget) {
  const existing = targetState.get(target);
  if (existing) return existing;

  const created = { lastInvalidatedAt: 0, pendingTimer: null as ReturnType<typeof setTimeout> | null };
  targetState.set(target, created);
  return created;
}

function getQueryKey(target: BookingQueryTarget): readonly string[] {
  switch (target) {
    case 'orders':
      return ['bookings', 'orders'];
    case 'reservations':
      return ['bookings', 'reservations'];
    default:
      return ['bookings'];
  }
}

function runInvalidate(queryClient: QueryClient, target: BookingQueryTarget) {
  const state = getState(target);
  state.lastInvalidatedAt = Date.now();
  state.pendingTimer = null;
  recordInvalidationProfile(target, 'executed');
  queryClient.invalidateQueries({ queryKey: getQueryKey(target), refetchType: 'active' });
}

export function invalidateBookingsThrottled(
  queryClient: QueryClient,
  target: BookingQueryTarget = 'all',
) {
  const state = getState(target);
  const now = Date.now();
  const remaining = MIN_INVALIDATE_GAP_MS - (now - state.lastInvalidatedAt);

  if (remaining <= 0) {
    if (state.pendingTimer) {
      clearTimeout(state.pendingTimer);
      state.pendingTimer = null;
    }
    runInvalidate(queryClient, target);
    return;
  }

  if (state.pendingTimer) {
    recordInvalidationProfile(target, 'coalesced');
    return;
  }

  recordInvalidationProfile(target, 'scheduled');
  state.pendingTimer = setTimeout(() => {
    runInvalidate(queryClient, target);
  }, remaining);
}

export function cancelPendingBookingsInvalidation() {
  for (const state of targetState.values()) {
    if (!state.pendingTimer) continue;
    clearTimeout(state.pendingTimer);
    state.pendingTimer = null;
  }
}
