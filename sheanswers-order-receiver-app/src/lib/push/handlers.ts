import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateBookingsThrottled, cancelPendingBookingsInvalidation } from '../queries/invalidateBookings';
import { reportSunmiDiagnostic } from '../diagnostics/sunmiDiagnostics';

/**
 * Wires up Expo notification listeners. Whenever a push arrives (foreground or
 * tap), invalidate the React Query cache so the bookings/orders lists re-fetch
 * immediately. The actual alert (sound/print) is then run by useNewItemAlert
 * once the new booking lands in the polled list, so the path is identical
 * regardless of whether the trigger was push or polling.
 */
export function usePushNotificationHandlers() {
  const qc = useQueryClient();

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown>;
      void reportSunmiDiagnostic({
        eventType: 'client_push_received',
        ok: true,
        orderDocumentId: typeof data.bookingDocumentId === 'string' ? data.bookingDocumentId : null,
        message: 'Push notification received while app was running.',
        details: data,
      });
      invalidateBookingsThrottled(qc);
    });
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, unknown>;
      void reportSunmiDiagnostic({
        eventType: 'client_push_tapped',
        ok: true,
        orderDocumentId: typeof data.bookingDocumentId === 'string' ? data.bookingDocumentId : null,
        message: 'Push notification opened by user.',
        details: data,
      });
      invalidateBookingsThrottled(qc);
    });
    return () => {
      sub.remove();
      tapSub.remove();
      cancelPendingBookingsInvalidation();
    };
  }, [qc]);
}
