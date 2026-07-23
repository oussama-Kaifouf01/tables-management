import { addMinutes, isAfter, parseISO } from 'date-fns';
import { isDeliveryOrder, isOrderBooking } from '../format/bookingSemantics';
import type { Booking } from '../../types/booking';

export const DEFAULT_SCHEDULED_ORDER_LEAD_MINUTES = 30;

export function getScheduledOrderLeadMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_SCHEDULED_ORDER_LEAD_MINUTES;
  }

  const rounded = Math.round(value);
  if (rounded < 0) return 0;
  if (rounded > 180) return 180;
  return rounded;
}

export function getPickupDate(order: Pick<Booking, 'date' | 'time' | 'dateTime'>): Date | null {
  if (order.date && order.time) {
    try {
      return parseISO(`${order.date}T${order.time}:00`);
    } catch {
      return null;
    }
  }

  if (order.dateTime) {
    try {
      return parseISO(order.dateTime);
    } catch {
      return null;
    }
  }

  return null;
}

export function hasExplicitAsapFlag(order: Pick<Booking, 'metadata' | 'asap'>): boolean | null {
  if (typeof order.asap === 'boolean') {
    return order.asap;
  }

  const asap = order.metadata?.asap;
  return typeof asap === 'boolean' ? asap : null;
}

export function isFutureScheduledOrder(
  order: Pick<Booking, 'source' | 'status' | 'metadata' | 'asap' | 'date' | 'time' | 'dateTime'>,
  now: Date,
  leadMinutes: number,
): boolean {
  if (!isOrderBooking(order)) {
    return false;
  }

  if (order.status !== 'request') {
    return false;
  }

  if (isDeliveryOrder(order)) {
    return false;
  }

  const explicitAsap = hasExplicitAsapFlag(order);
  if (explicitAsap === true) {
    return false;
  }

  const pickupAt = getPickupDate(order);
  if (!pickupAt) {
    return false;
  }

  return isAfter(pickupAt, addMinutes(now, leadMinutes));
}

export function isScheduledCollectionOrder(
  order: Pick<Booking, 'source' | 'metadata' | 'asap' | 'date' | 'time' | 'dateTime' | 'fulfillmentMethod'>,
): boolean {
  if (!isOrderBooking(order)) {
    return false;
  }

  if (isDeliveryOrder(order)) {
    return false;
  }

  if (hasExplicitAsapFlag(order) === true) {
    return false;
  }

  return !!getPickupDate(order);
}

export function isNowOrder(
  order: Pick<Booking, 'source' | 'status' | 'metadata' | 'asap' | 'date' | 'time' | 'dateTime'>,
  now: Date,
  leadMinutes: number,
): boolean {
  return !isFutureScheduledOrder(order, now, leadMinutes);
}

export function getCollectionAlertPhase(
  order: Pick<Booking, 'source' | 'status' | 'metadata' | 'asap' | 'date' | 'time' | 'dateTime'>,
  now: Date,
  leadMinutes: number,
): 'future' | 'now' | null {
  if (!isOrderBooking(order)) {
    return null;
  }

  if (order.status !== 'request') {
    return null;
  }

  return isFutureScheduledOrder(order, now, leadMinutes) ? 'future' : 'now';
}
