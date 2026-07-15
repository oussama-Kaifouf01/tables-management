import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { startLoopingOrderAlert } from '../alerts/orderAlert';
import { getBookingsWsUrl } from '../api/client';
import { logCrashBreadcrumb } from '../diagnostics/crashReporter';
import { recordRealtimeProfile } from '../diagnostics/performanceProfiler';
import { useAuthStore } from '../store/authStore';
import { useRealtimeStore } from './store';
import { useSettingsStore } from '../store/settingsStore';
import { cancelPendingBookingsInvalidation, invalidateBookingsThrottled } from '../queries/invalidateBookings';

interface ReceiverEvent {
  type?: 'ready' | 'booking:new' | 'bookings:changed';
  source?: string;
  bookingDocumentId?: string;
  bookingKind?: 'reservation' | 'order';
  fulfillmentMethod?: 'pickup' | 'delivery';
}

function getQueryTargetForEvent(payload: ReceiverEvent): 'orders' | 'reservations' | 'all' {
  if (
    payload.bookingKind === 'order' ||
    payload.fulfillmentMethod === 'pickup' ||
    payload.fulfillmentMethod === 'delivery' ||
    payload.source === 'collection'
  ) {
    return 'orders';
  }

  if (payload.source) {
    return 'reservations';
  }

  return 'all';
}

export function useBookingsRealtime() {
  const token = useAuthStore((s) => s.token);
  const restaurantId = useAuthStore((s) => s.restaurantId);
  const qc = useQueryClient();
  const setSocketConnected = useRealtimeStore((s) => s.setSocketConnected);

  useEffect(() => {
    if (!token || !restaurantId) {
      setSocketConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let reconnectDelayMs = 3_000;

    const connect = () => {
      if (closed) return;

      ws = new WebSocket(getBookingsWsUrl(token));

      ws.onopen = () => {
        reconnectDelayMs = 3_000;
        setSocketConnected(true);
        logCrashBreadcrumb('realtime', 'socket_open');
        recordRealtimeProfile('open');
        invalidateBookingsThrottled(qc, 'all');
      };

      ws.onmessage = (event) => {
        let payload: ReceiverEvent | null = null;
        try {
          payload = JSON.parse(String(event.data)) as ReceiverEvent;
        } catch {
          return;
        }

        if (!payload?.type || payload.type === 'ready') return;
        recordRealtimeProfile('message', payload.type);
        const target = getQueryTargetForEvent(payload);
        invalidateBookingsThrottled(qc, target);

        if (
          payload.type === 'booking:new' &&
          target === 'orders' &&
          payload.bookingDocumentId &&
          AppState.currentState === 'active' &&
          useSettingsStore.getState().soundOn
        ) {
          void startLoopingOrderAlert(payload.bookingDocumentId).catch((err) => {
            console.warn('[realtime] immediate order alert failed', err);
          });
        }

        if (payload.bookingDocumentId) {
          qc.invalidateQueries({
            queryKey: ['booking', payload.bookingDocumentId],
            refetchType: 'active',
          });
        }
      };

      ws.onerror = () => {
        logCrashBreadcrumb('realtime', 'socket_error');
        recordRealtimeProfile('error');
        ws?.close();
      };

      ws.onclose = () => {
        setSocketConnected(false);
        logCrashBreadcrumb('realtime', 'socket_closed');
        recordRealtimeProfile('close');
        if (closed) return;

        reconnectTimer = setTimeout(() => {
          connect();
        }, reconnectDelayMs);
        reconnectDelayMs = Math.min(reconnectDelayMs * 2, 15_000);
      };
    };

    connect();

    return () => {
      closed = true;
      setSocketConnected(false);
      cancelPendingBookingsInvalidation();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [qc, restaurantId, setSocketConnected, token]);
}
