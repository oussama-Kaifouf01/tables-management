import i18n from '../i18n';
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

const STATUS_VISUALS: Record<BookingStatus, Omit<StatusVisuals, 'label'>> = {
  request: { bg: colors.accent.amberDim, fg: colors.accent.amber },
  approved: { bg: colors.accent.greenDim, fg: colors.accent.green },
  arrived: { bg: colors.accent.blueDim, fg: colors.accent.blue },
  in_delivery: { bg: colors.accent.violetDim, fg: colors.accent.violet },
  seated: { bg: colors.accent.violetDim, fg: colors.accent.violet },
  left: { bg: 'rgba(138,138,138,0.18)', fg: '#a8a8a8' },
  no_show: { bg: colors.accent.redDim, fg: colors.accent.red },
  canceled: { bg: 'rgba(192,97,74,0.10)', fg: 'rgba(192,97,74,0.70)' },
  waitlist: { bg: colors.accent.orangeDim, fg: colors.accent.orange },
};

const COLLECTION_STATUS_VISUALS: Record<Exclude<BookingStatus, 'seated' | 'waitlist'>, Omit<StatusVisuals, 'label'>> = {
  request: { bg: colors.accent.greenDim, fg: colors.accent.green },
  approved: { bg: colors.accent.amberDim, fg: colors.accent.amber },
  arrived: { bg: colors.accent.blueDim, fg: colors.accent.blue },
  in_delivery: { bg: colors.accent.blueDim, fg: colors.accent.blue },
  left: { bg: colors.accent.greenDim, fg: colors.accent.green },
  no_show: { bg: colors.accent.redDim, fg: colors.accent.red },
  canceled: { bg: 'rgba(192,97,74,0.10)', fg: 'rgba(192,97,74,0.70)' },
};

export function getStatusVisuals(
  status: BookingStatus,
  source: BookingSource,
  metadata?: Booking['metadata'],
  fulfillmentMethod?: Booking['fulfillmentMethod'],
): StatusVisuals {
  if (isOrderBooking({ source, metadata, fulfillmentMethod })) {
    const visuals = COLLECTION_STATUS_VISUALS[status as keyof typeof COLLECTION_STATUS_VISUALS] ?? STATUS_VISUALS[status];
    return { ...visuals, label: i18n.t(`status.collection.${status}`, { defaultValue: i18n.t(`status.${status}`) }) };
  }
  return { ...STATUS_VISUALS[status], label: i18n.t(`status.${status}`) };
}

export function getSourceLabel(source: BookingSource): string {
  const key = `source.${source}`;
  const translated = i18n.t(key);
  return translated === key ? source : translated;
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
  const t = (k: string) => i18n.t(`actions.${k}`)

  if (status === 'canceled' || status === 'no_show') {
    const restoreTarget = getRestoreTargetStatus(booking)
    return restoreTarget
      ? [{ label: t('restore'), targetStatus: restoreTarget, variant: 'default' }]
      : []
  }

  if (isOrderBooking({ source, metadata: booking.metadata, fulfillmentMethod: booking.fulfillmentMethod })) {
    const isDelivery = isDeliveryBooking(booking);

    switch (status) {
      case 'request':
        return [
          { label: t('accept'), targetStatus: 'approved', variant: 'primary' },
          { label: t('cancel'), targetStatus: 'canceled', variant: 'danger' },
        ];
      case 'approved':
        return [
          isDelivery
            ? { label: t('inDelivery'), targetStatus: 'in_delivery', variant: 'primary' }
            : { label: t('ready'), targetStatus: 'arrived', variant: 'primary' },
          { label: t('cancel'), targetStatus: 'canceled', variant: 'danger' },
        ];
      case 'arrived':
        return isDelivery
          ? [
              { label: t('inDelivery'), targetStatus: 'in_delivery', variant: 'primary' },
              { label: t('noShow'), targetStatus: 'no_show', variant: 'danger' },
            ]
          : [
              { label: t('collected'), targetStatus: 'left', variant: 'primary' },
              { label: t('noShow'), targetStatus: 'no_show', variant: 'danger' },
            ];
      case 'in_delivery':
        return [
          { label: t('delivered'), targetStatus: 'left', variant: 'primary' },
          { label: t('noShow'), targetStatus: 'no_show', variant: 'danger' },
        ];
      default:
        return [];
    }
  }

  switch (status) {
    case 'request':
      return [
        { label: t('approve'), targetStatus: 'approved', variant: 'primary' },
        { label: t('decline'), targetStatus: 'canceled', variant: 'danger' },
      ];
    case 'approved':
      return [
        { label: t('markArrived'), targetStatus: 'arrived', variant: 'primary' },
        { label: t('cancel'), targetStatus: 'canceled', variant: 'danger' },
      ];
    case 'arrived':
    case 'seated':
      return [
        { label: t('markLeft'), targetStatus: 'left', variant: 'default' },
        { label: t('noShow'), targetStatus: 'no_show', variant: 'danger' },
      ];
    case 'waitlist':
      return [
        { label: t('approve'), targetStatus: 'approved', variant: 'primary' },
        { label: t('cancel'), targetStatus: 'canceled', variant: 'danger' },
      ];
    default:
      return [];
  }
}
