import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../store/settingsStore';
import { useAuthStore } from '../store/authStore';
import { printReceipt } from '../printer';
import { buildReceipt } from '../format/receipt';
import { markSeen } from '../api/bookings';
import {
  playOrderAlertSound,
  reconcileLoopingOrderAlert,
  startLoopingOrderAlert,
} from '../alerts/orderAlert';
import { getCollectionAlertPhase, getScheduledOrderLeadMinutes } from '../orders/queue';
import { reportSunmiDiagnostic } from '../diagnostics/sunmiDiagnostics';
import { stopNativeOrderAlarm } from '../native/sunmiAlarm';
import type { Booking } from '../../types/booking';

interface AlertContext {
  isCollection: boolean;
  loopSound?: boolean;
}

async function fireAlert(booking: Booking, restaurantName: string, ctx: AlertContext) {
  stopNativeOrderAlarm(booking.documentId);

  const settings = useSettingsStore.getState();
  void reportSunmiDiagnostic({
    eventType: 'client_alert_started',
    ok: null,
    orderDocumentId: booking.documentId,
    message: 'New order alert flow started.',
    details: {
      status: booking.status,
      soundOn: settings.soundOn,
      vibrateOn: settings.vibrateOn,
      isCollection: ctx.isCollection,
      loopSound: ctx.loopSound !== false,
    },
  });

  if (settings.vibrateOn) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  if (settings.soundOn && AppState.currentState === 'active') {
    try {
      if (ctx.loopSound === false) {
        await playOrderAlertSound();
      } else {
        await startLoopingOrderAlert(booking.documentId);
      }
      void reportSunmiDiagnostic({
        eventType: 'client_alert_sound_started',
        ok: true,
        orderDocumentId: booking.documentId,
        message: 'Order alert sound started.',
      });
    } catch (err) {
      console.warn('[alert] sound playback failed', err);
      void reportSunmiDiagnostic({
        eventType: 'client_alert_sound_failed',
        ok: false,
        orderDocumentId: booking.documentId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  } else {
    void reportSunmiDiagnostic({
      eventType: 'client_alert_sound_skipped',
      ok: false,
      orderDocumentId: booking.documentId,
      message: settings.soundOn ? 'Sound skipped because app is not active.' : 'Sound skipped because sound is disabled.',
      details: { soundOn: settings.soundOn, appState: AppState.currentState },
    });
  }

  const shouldPrint = ctx.isCollection ? false : settings.autoPrintBookings;
  if (shouldPrint) {
    try {
      const ticketLogoUrl = useAuthStore.getState().ticketLogoUrl;
      const currency = useAuthStore.getState().restaurantCurrency ?? 'EUR';
      await printReceipt(buildReceipt(booking, restaurantName, ticketLogoUrl, currency, {
        printEstimatedReadyTime: settings.printEstimatedReadyTime,
      }));
      void reportSunmiDiagnostic({
        eventType: 'client_auto_print_succeeded',
        ok: true,
        orderDocumentId: booking.documentId,
        message: 'Auto print succeeded.',
      });
    } catch (err) {
      console.warn('[alert] print failed', err);
      void reportSunmiDiagnostic({
        eventType: 'client_auto_print_failed',
        ok: false,
        orderDocumentId: booking.documentId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  try {
    await markSeen(booking.documentId);
    void reportSunmiDiagnostic({
      eventType: 'client_order_mark_seen_succeeded',
      ok: true,
      orderDocumentId: booking.documentId,
      message: 'Order marked seen by restaurant.',
    });
  } catch {
    void reportSunmiDiagnostic({
      eventType: 'client_order_mark_seen_failed',
      ok: false,
      orderDocumentId: booking.documentId,
      message: 'Failed to mark order seen by restaurant.',
    });
  }
}

/**
 * Watches a booking list and fires an alert (vibrate/sound/print)
 * when a booking is observed whose createdAt is newer than the persisted
 * lastSeenAt watermark. Skips bookings already flagged seenByRestaurant=true.
 *
 * On first render after app launch the watermark is set to the latest item's
 * createdAt so we don't re-alert on existing history.
 */
export function useNewItemAlert(
  bookings: Booking[] | undefined,
  opts: { isCollection: boolean; scheduledLeadMinutes?: number },
) {
  const restaurantName = useAuthStore((s) => s.restaurantName) ?? 'Restaurant';
  const initialized = useRef(false);

  useEffect(() => {
    if (!bookings || bookings.length === 0) {
      if (opts.isCollection) {
        const phases = useSettingsStore.getState().collectionOrderAlertPhaseById;
        if (Object.keys(phases).length > 0) {
          useSettingsStore.getState().set('collectionOrderAlertPhaseById', {});
        }
      }
      return;
    }

    void reconcileLoopingOrderAlert(bookings);

    if (opts.isCollection) {
      const leadMinutes = getScheduledOrderLeadMinutes(opts.scheduledLeadMinutes);
      const now = new Date();
      const settings = useSettingsStore.getState();
      const previousPhases = settings.collectionOrderAlertPhaseById;
      const nextPhases: Record<string, 'future' | 'now'> = {};

      for (const booking of bookings) {
        const phase = getCollectionAlertPhase(booking, now, leadMinutes);
        if (!phase) continue;

        nextPhases[booking.documentId] = phase;
        const previousPhase = previousPhases[booking.documentId];
        const becameLive = phase === 'now' && previousPhase === 'future';
        const isNewLiveOrder = phase === 'now' && previousPhase === undefined;

        if (!booking.seenByRestaurant && (becameLive || isNewLiveOrder)) {
          void fireAlert(booking, restaurantName, {
            isCollection: true,
            loopSound: booking.status === 'request',
          });
        }
      }

      initialized.current = true;

      const phasesChanged =
        Object.keys(previousPhases).length !== Object.keys(nextPhases).length ||
        Object.entries(nextPhases).some(([documentId, phase]) => previousPhases[documentId] !== phase);

      if (phasesChanged) {
        useSettingsStore.getState().set('collectionOrderAlertPhaseById', nextPhases);
      }

      return;
    }

    const settings = useSettingsStore.getState();
    const lastSeenIso = settings.lastSeenAt;
    const lastSeenMs = lastSeenIso ? Date.parse(lastSeenIso) : 0;

    if (!initialized.current) {
      initialized.current = true;
      const maxIso = bookings.reduce((acc, b) => (b.createdAt > acc ? b.createdAt : acc), '');
      if (maxIso && (!lastSeenIso || Date.parse(maxIso) > lastSeenMs)) {
        useSettingsStore.getState().set('lastSeenAt', maxIso);
      }
      return;
    }

    const fresh = bookings.filter((b) => {
      if (b.seenByRestaurant) return false;
      const ms = Date.parse(b.createdAt);
      return ms > lastSeenMs;
    });

    if (fresh.length === 0) return;

    let maxIso = lastSeenIso ?? '';
    for (const b of fresh) {
      void fireAlert(b, restaurantName, { isCollection: opts.isCollection });
      if (b.createdAt > maxIso) maxIso = b.createdAt;
    }
    if (maxIso) useSettingsStore.getState().set('lastSeenAt', maxIso);
  }, [bookings, opts.isCollection, opts.scheduledLeadMinutes, restaurantName]);
}
