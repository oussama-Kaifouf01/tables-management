import { Alert } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listBookings, listOrders, getBooking, markSeen, updateStatus } from '../api/bookings';
import { resolveLoopingOrderAlert } from '../alerts/orderAlert';
import { useAuthStore } from '../store/authStore';
import { useSettingsStore } from '../store/settingsStore';
import { todayDateString } from '../format/date';
import { isOrderBooking } from '../format/bookingSemantics';
import { useRealtimeStore } from '../realtime/store';
import { logCrashBreadcrumb } from '../diagnostics/crashReporter';
import { invalidateBookingsThrottled } from '../queries/invalidateBookings';
import { buildReceipt } from '../format/receipt';
import { printReceipt } from '../printer';
import { reportSunmiDiagnostic } from '../diagnostics/sunmiDiagnostics';
import type { Booking } from '../../types/booking';

function patchBookingInList(
  bookings: Booking[] | undefined,
  documentId: string,
  patch: Partial<Booking>,
): Booking[] | undefined {
  if (!bookings) return bookings;
  let changed = false;

  const next = bookings.map((booking) => {
    if (booking.documentId !== documentId) {
      return booking;
    }

    changed = true;
    return {
      ...booking,
      ...patch,
    };
  });

  return changed ? next : bookings;
}

export function useReservations(enabled = true) {
  const restaurantId = useAuthStore((s) => s.restaurantId);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const socketConnected = useRealtimeStore((s) => s.socketConnected);

  return useQuery({
    queryKey: ['bookings', 'reservations', restaurantId],
    queryFn: () =>
      listBookings({
        restaurantId: restaurantId!,
        fromDate: todayDateString(),
        includeCanceled: true,
        includeNoShow: true,
      }).then((bookings) => bookings.filter((booking) => !isOrderBooking(booking))),
    enabled: !!restaurantId && enabled,
    refetchInterval: enabled && !socketConnected ? pollIntervalSec * 1000 : false,
    refetchIntervalInBackground: false,
  });
}

export function useOrders(enabled = true) {
  const restaurantId = useAuthStore((s) => s.restaurantId);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const socketConnected = useRealtimeStore((s) => s.socketConnected);

  return useQuery({
    queryKey: ['bookings', 'orders', restaurantId],
    queryFn: async () => {
      try {
        const orders = await listOrders({
          restaurantId: restaurantId!,
          fromDate: todayDateString(),
          includeCanceled: true,
          includeNoShow: true,
        });
        void reportSunmiDiagnostic({
          eventType: 'client_orders_fetch_succeeded',
          ok: true,
          message: `Fetched ${orders.length} order(s).`,
          details: {
            count: orders.length,
            socketConnected,
            latestOrderDocumentId: orders[0]?.documentId ?? null,
            latestOrderStatus: orders[0]?.status ?? null,
            latestOrderSeenByRestaurant: orders[0]?.seenByRestaurant ?? null,
          },
        });
        return orders;
      } catch (err) {
        void reportSunmiDiagnostic({
          eventType: 'client_orders_fetch_failed',
          ok: false,
          message: err instanceof Error ? err.message : String(err),
          details: { socketConnected },
        });
        throw err;
      }
    },
    enabled: !!restaurantId && enabled,
    refetchInterval: enabled && !socketConnected ? pollIntervalSec * 1000 : false,
    refetchIntervalInBackground: false,
  });
}

export function useBooking(documentId: string | undefined) {
  return useQuery({
    queryKey: ['booking', documentId],
    queryFn: () => getBooking(documentId!),
    enabled: !!documentId,
  });
}

export function useMarkSeen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => markSeen(documentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'], refetchType: 'active' });
    },
  });
}

export function useUpdateStatus() {
  const qc = useQueryClient();
  const restaurantName = useAuthStore((s) => s.restaurantName) ?? 'Restaurant';
  const restaurantCurrency = useAuthStore((s) => s.restaurantCurrency) ?? 'EUR';
  const ticketLogoUrl = useAuthStore((s) => s.ticketLogoUrl);
  return useMutation({
    mutationFn: ({
      documentId,
      status,
      booking,
      estimatedReadyMinutes,
      readyDate,
      readyTime,
    }: {
      documentId: string;
      status: string;
      booking?: Booking;
      skipOrderPrint?: boolean;
      estimatedReadyMinutes?: number;
      readyDate?: string;
      readyTime?: string;
    }) =>
      updateStatus(
        documentId,
        status,
        estimatedReadyMinutes != null || readyDate || readyTime
          ? { estimatedReadyMinutes, date: readyDate, time: readyTime }
          : undefined,
        booking && isOrderBooking(booking) ? 'order' : 'booking',
      ),
    onSuccess: async (_, { documentId, status, booking, skipOrderPrint, estimatedReadyMinutes, readyDate, readyTime }) => {
      const patch: Partial<Booking> = {
        status: status as Booking['status'],
      };
      if (estimatedReadyMinutes != null) {
        patch.estimatedReadyMinutes = estimatedReadyMinutes;
      }
      if (readyDate) {
        patch.date = readyDate;
      }
      if (readyTime) {
        patch.time = readyTime;
      }

      qc.setQueryData<Booking[]>(['bookings', 'orders', useAuthStore.getState().restaurantId], (current) =>
        patchBookingInList(current, documentId, patch),
      );
      qc.setQueryData<Booking[]>(['bookings', 'reservations', useAuthStore.getState().restaurantId], (current) =>
        patchBookingInList(current, documentId, patch),
      );
      qc.setQueryData<Booking | undefined>(['booking', documentId], (current) =>
        current ? { ...current, ...patch } : current,
      );

      if (
        booking && isOrderBooking(booking) &&
        booking.status === 'request' &&
        status === 'approved'
      ) {
        const settings = useSettingsStore.getState();
        if (skipOrderPrint || !settings.autoPrintOrders) {
          void reportSunmiDiagnostic({
            eventType: 'client_auto_print_skipped',
            ok: null,
            orderDocumentId: documentId,
            message: skipOrderPrint
              ? 'Auto print skipped by caller.'
              : 'Auto print skipped because order auto-print is disabled.',
            details: {
              skipOrderPrint: skipOrderPrint === true,
              autoPrintOrders: settings.autoPrintOrders,
            },
          });
        } else {
          try {
            const acceptedBooking = {
              ...booking,
              status: 'approved' as const,
              estimatedReadyMinutes: estimatedReadyMinutes ?? booking.estimatedReadyMinutes,
              date: readyDate ?? booking.date,
              time: readyTime ?? booking.time,
            };
            logCrashBreadcrumb('printer', 'auto_print_on_accept_started', { documentId });
            await printReceipt(
              buildReceipt(
                acceptedBooking,
                restaurantName,
                ticketLogoUrl,
                restaurantCurrency,
                { printEstimatedReadyTime: settings.printEstimatedReadyTime },
              ),
            );
            logCrashBreadcrumb('printer', 'auto_print_on_accept_succeeded', { documentId });
            void reportSunmiDiagnostic({
              eventType: 'client_auto_print_succeeded',
              ok: true,
              orderDocumentId: documentId,
              message: 'Auto print succeeded after order acceptance.',
              details: {
                printEstimatedReadyTime: settings.printEstimatedReadyTime,
              },
            });
          } catch (err) {
            logCrashBreadcrumb('printer', 'auto_print_on_accept_failed', {
              documentId,
              message: err instanceof Error ? err.message : String(err),
            });
            console.warn('[printer] print on accept failed', err);
            void reportSunmiDiagnostic({
              eventType: 'client_auto_print_failed',
              ok: false,
              orderDocumentId: documentId,
              message: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }

      await resolveLoopingOrderAlert(documentId, status);
      if (booking && isOrderBooking(booking)) {
        invalidateBookingsThrottled(qc, 'orders');
      } else if (booking?.source) {
        invalidateBookingsThrottled(qc, 'reservations');
      } else {
        invalidateBookingsThrottled(qc, 'all');
      }
      qc.invalidateQueries({ queryKey: ['booking', documentId], refetchType: 'active' });
    },
    onError: (err, { documentId, status }) => {
      const message = err instanceof Error ? err.message : String(err);
      logCrashBreadcrumb('mutation', 'update_status_failed', { documentId, status, message });
      Alert.alert('Update failed', `Could not set status to "${status}".\n\n${message}`);
    },
  });
}
