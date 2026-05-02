import { colors } from '../../theme/tokens';
import type { Booking, BookingStatus, BookingSource } from '../../types/booking';
import {
  getBookingMetadata,
  isDeliveryOrder as isDeliveryBooking,
  isOrderBooking,
} from './bookingSemantics';

export interface StatusVisuals {
  label: string;
  bg: string;
  fg: string;
}

export const STATUS_CONFIG: Record<BookingStatus, StatusVisuals> = {
  request: { label: 'Request', bg: colors.accent.amberDim, fg: colors.accent.amber },
  approved: { label: 'Confirmed', bg: colors.accent.greenDim, fg: colors.accent.green },
  arrived: { label: 'Arrived', bg: colors.accent.blueDim, fg: colors.accent.blue },
  in_delivery: { label: 'In Delivery', bg: colors.accent.violetDim, fg: colors.accent.violet },
  seated: { label: 'Seated', bg: colors.accent.violetDim, fg: colors.accent.violet },
  left: { label: 'Left', bg: 'rgba(138,138,138,0.18)', fg: '#a8a8a8' },
  no_show: { label: 'No Show', bg: colors.accent.redDim, fg: colors.accent.red },
  canceled: { label: 'Canceled', bg: 'rgba(192,97,74,0.10)', fg: 'rgba(192,97,74,0.70)' },
  waitlist: { label: 'Waitlist', bg: colors.accent.orangeDim, fg: colors.accent.orange },
};

export const COLLECTION_STATUS_CONFIG: Record<Exclude<BookingStatus, 'seated' | 'waitlist'>, StatusVisuals> = {
  request: { label: 'New', bg: colors.accent.greenDim, fg: colors.accent.green },
  approved: { label: 'Preparing', bg: colors.accent.amberDim, fg: colors.accent.amber },
  arrived: { label: 'Ready', bg: colors.accent.blueDim, fg: colors.accent.blue },
  in_delivery: { label: 'In Delivery', bg: colors.accent.blueDim, fg: colors.accent.blue },
  left: { label: 'Collected', bg: colors.accent.greenDim, fg: colors.accent.green },
  no_show: { label: 'No Show', bg: colors.accent.redDim, fg: colors.accent.red },
  canceled: { label: 'Canceled', bg: 'rgba(192,97,74,0.10)', fg: 'rgba(192,97,74,0.70)' },
};

export function getStatusVisuals(
  status: BookingStatus,
  source: BookingSource,
  metadata?: Booking['metadata'],
  fulfillmentMethod?: Booking['fulfillmentMethod'],
): StatusVisuals {
  if (isOrderBooking({ source, metadata, fulfillmentMethod })) {
    return COLLECTION_STATUS_CONFIG[status as keyof typeof COLLECTION_STATUS_CONFIG] ?? STATUS_CONFIG[status];
  }
  return STATUS_CONFIG[status];
}

export function getSourceLabel(source: BookingSource): string {
  switch (source) {
    case 'she_answers':
      return 'SheAnswers';
    case 'website':
      return 'Booking page';
    case 'collection':
      return 'Collection';
    case 'phone':
      return 'Phone';
    case 'walkin':
      return 'Walk-in';
    default:
      return source;
  }
}

export function getSourceColor(source: BookingSource): { bg: string; fg: string } {
  switch (source) {
    case 'she_answers':
      return { bg: colors.accent.violetDim, fg: colors.accent.violet };
    case 'collection':
      return { bg: colors.accent.amberDim, fg: colors.accent.amber };
    case 'website':
      return { bg: colors.accent.blueDim, fg: colors.accent.blue };
    default:
      return { bg: 'rgba(255,255,255,0.06)', fg: colors.text.secondary };
  }
}

export interface StatusAction {
  label: string;
  targetStatus: BookingStatus;
  variant: 'primary' | 'danger' | 'default';
}

export function isDeliveryOrder(booking: Pick<Booking, 'source' | 'metadata' | 'fulfillmentMethod'>): boolean {
  return isDeliveryBooking(booking);
}

function getRestoreTargetStatus(
  booking: Pick<Booking, 'status' | 'source' | 'metadata' | 'fulfillmentMethod'>,
): BookingStatus | null {
  const previous = getBookingMetadata(booking).previousStatusBeforeTerminal
  if (
    previous === 'request' ||
    previous === 'approved' ||
    previous === 'arrived' ||
    previous === 'in_delivery' ||
    previous === 'seated' ||
    previous === 'left' ||
    previous === 'waitlist'
  ) {
    return previous
  }

  if (booking.status === 'canceled' || booking.status === 'no_show') {
    return isOrderBooking(booking) ? 'request' : 'approved'
  }

  return null
}

export function getStatusActions(
  booking: Pick<Booking, 'status' | 'source' | 'metadata' | 'fulfillmentMethod'>,
): StatusAction[] {
  const { status, source } = booking

  if (status === 'canceled' || status === 'no_show') {
    const restoreTarget = getRestoreTargetStatus(booking)
    return restoreTarget
      ? [{ label: 'Restore', targetStatus: restoreTarget, variant: 'default' }]
      : []
  }

  if (isOrderBooking({ source, metadata: booking.metadata, fulfillmentMethod: booking.fulfillmentMethod })) {
    const isDelivery = isDeliveryBooking(booking);

    switch (status) {
      case 'request':
        return [
          { label: 'Accept', targetStatus: 'approved', variant: 'primary' },
          { label: 'Cancel', targetStatus: 'canceled', variant: 'danger' },
        ];
      case 'approved':
        return [
          isDelivery
            ? { label: 'In Delivery', targetStatus: 'in_delivery', variant: 'primary' }
            : { label: 'Ready', targetStatus: 'arrived', variant: 'primary' },
          { label: 'Cancel', targetStatus: 'canceled', variant: 'danger' },
        ];
      case 'arrived':
        return isDelivery
          ? [
              { label: 'In Delivery', targetStatus: 'in_delivery', variant: 'primary' },
              { label: 'No Show', targetStatus: 'no_show', variant: 'danger' },
            ]
          : [
              { label: 'Collected', targetStatus: 'left', variant: 'primary' },
              { label: 'No Show', targetStatus: 'no_show', variant: 'danger' },
            ];
      case 'in_delivery':
        return [
          { label: 'Delivered', targetStatus: 'left', variant: 'primary' },
          { label: 'No Show', targetStatus: 'no_show', variant: 'danger' },
        ];
      default:
        return [];
    }
  }

  switch (status) {
    case 'request':
      return [
        { label: 'Approve', targetStatus: 'approved', variant: 'primary' },
        { label: 'Decline', targetStatus: 'canceled', variant: 'danger' },
      ];
    case 'approved':
      return [
        { label: 'Mark Arrived', targetStatus: 'arrived', variant: 'primary' },
        { label: 'Cancel', targetStatus: 'canceled', variant: 'danger' },
      ];
    case 'arrived':
    case 'seated':
      return [
        { label: 'Mark Left', targetStatus: 'left', variant: 'default' },
        { label: 'No Show', targetStatus: 'no_show', variant: 'danger' },
      ];
    case 'waitlist':
      return [
        { label: 'Approve', targetStatus: 'approved', variant: 'primary' },
        { label: 'Cancel', targetStatus: 'canceled', variant: 'danger' },
      ];
    default:
      return [];
  }
}
