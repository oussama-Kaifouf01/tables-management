import { memo, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AlertTriangle, Bike, CalendarClock, Clock3, PackageCheck, MapPin, Phone, Users } from 'lucide-react-native';
import type { Booking } from '../types/booking';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { Badge } from './ui/Badge';
import { Button, type ButtonVariant } from './ui/Button';
import { getStatusVisuals, getSourceColor, getSourceLabel, isDeliveryOrder } from '../lib/format/booking';
import { isOrderBooking } from '../lib/format/bookingSemantics';
import { formatDate, formatRelative } from '../lib/format/date';
import { getPickupDate, isScheduledCollectionOrder } from '../lib/orders/queue';

interface CardAction {
  label: string;
  onPress: () => void;
  loading?: boolean;
  variant?: ButtonVariant;
}

interface Props {
  booking: Booking;
  onPress: () => void;
  onDetailsPress?: () => void;
  primaryAction?: CardAction;
  secondaryAction?: CardAction;
  onCallPress?: () => void;
  noShowCount?: number;
  onHistoryPress?: () => void;
  hideStatusTags?: boolean;
  compactOrder?: boolean;
}

const TIMER_INTERVAL_MS = 10_000;
const DUE_NOW_WINDOW_MS = 30_000;

function isValidTime(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function formatTimerDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }

  return `${seconds}s`;
}

function normalizeNote(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLowerCase();
  const emptyValues = new Set(['none', 'no note', 'no notes', 'null', 'undefined', 'n/a', 'na', '-', '--']);
  return emptyValues.has(normalized) ? null : trimmed;
}

function getApprovedOrderReadyTime(booking: Booking): number | null {
  const estimatedReadyMinutes = Number(booking.estimatedReadyMinutes);
  const updatedAt = new Date(booking.updatedAt).getTime();
  if (Number.isFinite(estimatedReadyMinutes) && isValidTime(updatedAt)) {
    return updatedAt + Math.max(0, estimatedReadyMinutes) * 60_000;
  }

  const pickupAt = getPickupDate(booking)?.getTime();
  return pickupAt && isValidTime(pickupAt) ? pickupAt : null;
}

function getTimerLabel(booking: Booking, nowMs: number, t: TFunction, isScheduledOrder: boolean): string | null {
  if (!isOrderBooking(booking) || (booking.status !== 'request' && booking.status !== 'approved')) {
    return null;
  }

  const createdAt = new Date(booking.createdAt).getTime();

  if (booking.status === 'request' && !isScheduledOrder) {
    return isValidTime(createdAt)
      ? t('bookingCard.timer.waiting', { time: formatTimerDuration(nowMs - createdAt) })
      : null;
  }

  let targetTime: number | null = null;
  if (booking.status === 'approved') {
    targetTime = getApprovedOrderReadyTime(booking);
  } else {
    targetTime = getPickupDate(booking)?.getTime() ?? null;
  }

  if (targetTime && isValidTime(targetTime)) {
    const diff = targetTime - nowMs;
    if (Math.abs(diff) <= DUE_NOW_WINDOW_MS) {
      return t('bookingCard.timer.dueNow');
    }

    return diff > 0
      ? t('bookingCard.timer.dueIn', { time: formatTimerDuration(diff) })
      : t('bookingCard.timer.overdue', { time: formatTimerDuration(Math.abs(diff)) });
  }

  return isValidTime(createdAt)
    ? t('bookingCard.timer.waiting', { time: formatTimerDuration(nowMs - createdAt) })
    : null;
}

function getTimerTone(booking: Booking, nowMs: number, isScheduledOrder: boolean): string {
  if (!isOrderBooking(booking) || (booking.status !== 'request' && booking.status !== 'approved')) {
    return colors.text.primary;
  }

  if (booking.status === 'request' && !isScheduledOrder) {
    return colors.accent.green;
  }

  const targetTime = booking.status === 'approved'
    ? getApprovedOrderReadyTime(booking)
    : getPickupDate(booking)?.getTime() ?? null;

  if (!targetTime || !isValidTime(targetTime)) {
    return colors.accent.green;
  }

  const diff = targetTime - nowMs;
  if (diff < -DUE_NOW_WINDOW_MS) return colors.accent.red;
  if (Math.abs(diff) <= DUE_NOW_WINDOW_MS) return colors.accent.amber;
  return colors.text.primary;
}

function getTimerBackground(booking: Booking, nowMs: number, isScheduledOrder: boolean): string {
  if (!isOrderBooking(booking) || (booking.status !== 'request' && booking.status !== 'approved')) {
    return colors.bg.elevated;
  }

  if (booking.status === 'request' && !isScheduledOrder) {
    return colors.accent.greenDim;
  }

  const targetTime = booking.status === 'approved'
    ? getApprovedOrderReadyTime(booking)
    : getPickupDate(booking)?.getTime() ?? null;

  if (!targetTime || !isValidTime(targetTime)) {
    return colors.accent.greenDim;
  }

  const diff = targetTime - nowMs;
  if (diff < -DUE_NOW_WINDOW_MS) return colors.accent.redDim;
  if (Math.abs(diff) <= DUE_NOW_WINDOW_MS) return colors.accent.amberDim;
  return colors.bg.elevated;
}

function getPrimaryActionLabel(booking: Booking, action: CardAction | undefined, t: TFunction) {
  if (!action) return null;

  // Match by the translated action label coming from getStatusActions.
  if (isOrderBooking(booking)) {
    if (action.label === t('actions.accept')) return t('bookingCard.actions.acceptOrder');
    if (action.label === t('actions.ready')) return t('bookingCard.actions.markReady');
    if (action.label === t('actions.collected')) return t('bookingCard.actions.markCollected');
    if (action.label === t('actions.delivered')) return t('bookingCard.actions.markDelivered');
    return action.label;
  }

  if (action.label === t('actions.approve')) return t('bookingCard.actions.approveBooking');
  if (action.label === t('actions.markArrived')) return t('bookingCard.actions.guestArrived');
  if (action.label === t('actions.markLeft')) return t('bookingCard.actions.closeBooking');
  return action.label;
}

function getUrgencyStyle(booking: Booking, t: TFunction) {
  if (isOrderBooking(booking)) {
    if (booking.status === 'request') {
        return {
          rail: colors.accent.green,
          chipBg: colors.accent.greenDim,
          chipFg: colors.accent.green,
          surface: 'rgba(122,158,126,0.12)',
          label: t('bookingCard.urgency.newOrder'),
        };
      }

    if (booking.status === 'approved') {
      return {
        rail: colors.accent.amber,
        chipBg: colors.accent.amberDim,
        chipFg: colors.accent.amber,
        surface: 'rgba(232,168,56,0.12)',
        label: t('bookingCard.urgency.preparing'),
      };
    }

    if (booking.status === 'arrived') {
      return {
        rail: colors.accent.blue,
        chipBg: colors.accent.blueDim,
        chipFg: colors.accent.blue,
        surface: 'rgba(107,159,212,0.12)',
        label: t('bookingCard.urgency.ready'),
      };
    }

    if (booking.status === 'in_delivery') {
      return {
        rail: colors.accent.blue,
        chipBg: colors.accent.blueDim,
        chipFg: colors.accent.blue,
        surface: 'rgba(107,159,212,0.12)',
        label: t('bookingCard.urgency.inDelivery'),
      };
    }

    if (booking.status === 'left') {
      return {
        rail: colors.accent.green,
        chipBg: colors.accent.greenDim,
        chipFg: colors.accent.green,
        surface: 'rgba(122,158,126,0.12)',
        label: isDeliveryOrder(booking) ? t('bookingCard.urgency.delivered') : t('bookingCard.urgency.collected'),
      };
    }
  }

  if (booking.status === 'request' || booking.status === 'waitlist') {
    return {
      rail: colors.accent.amber,
      chipBg: colors.accent.amberDim,
      chipFg: colors.accent.amber,
      surface: colors.bg.surface,
      label: t('bookingCard.urgency.needsAction'),
    };
  }

  if (booking.status === 'arrived' || booking.status === 'seated') {
    return {
      rail: colors.accent.green,
      chipBg: colors.accent.greenDim,
      chipFg: colors.accent.green,
      surface: colors.bg.surface,
      label: t('bookingCard.urgency.inService'),
    };
  }

  if (booking.status === 'approved') {
    return {
      rail: colors.accent.blue,
      chipBg: colors.accent.blueDim,
      chipFg: colors.accent.blue,
      surface: colors.bg.surface,
      label: t('bookingCard.urgency.scheduled'),
    };
  }

  return {
    rail: colors.border.default,
    chipBg: colors.bg.elevated,
    chipFg: colors.text.secondary,
    surface: colors.bg.surface,
    label: t('bookingCard.urgency.queue'),
  };
}

function BookingCardInner({
  booking,
  onPress,
  onDetailsPress,
  primaryAction,
  secondaryAction,
  onCallPress,
  noShowCount = 0,
  onHistoryPress,
  hideStatusTags = false,
  compactOrder = false,
}: Props) {
  const { t } = useTranslation();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const status = getStatusVisuals(booking.status, booking.source, booking.metadata, booking.fulfillmentMethod);
  const sourceColor = getSourceColor(booking.source);
  const urgency = getUrgencyStyle(booking, t);
  const isCollection = isOrderBooking(booking);
  const isDelivery = isDeliveryOrder(booking);
  const isScheduledOrder = isScheduledCollectionOrder(booking);
  const cardSurface = isCollection ? urgency.surface : colors.bg.surface;
  const softenedChrome = hideStatusTags && isCollection;
  const note = normalizeNote(booking.comment ?? booking.note);
  const itemCount = (booking.preOrderItems ?? []).reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  const tableNames = (booking.bookingTables ?? []).map((tbl) => tbl.name).join(', ');
  const primaryActionLabel = getPrimaryActionLabel(booking, primaryAction, t);
  const timerLabel = getTimerLabel(booking, nowMs, t, isScheduledOrder);
  const timerColor = getTimerTone(booking, nowMs, isScheduledOrder);
  const timerBg = getTimerBackground(booking, nowMs, isScheduledOrder);
  const useCompactLayout = compactOrder && isCollection;
  const summaryLabel = isCollection
    ? t('bookingCard.summaryItems', { count: itemCount || 0 })
    : booking.duration > 0
      ? t('bookingCard.summaryGuestsWithDuration', { count: booking.people, minutes: booking.duration })
      : t('bookingCard.summaryGuests', { count: booking.people });
  const scheduleLabel = isCollection
    ? isScheduledOrder
      ? t('bookingCard.scheduledReadyAt', { date: formatDate(booking.date), time: booking.time })
      : (isDelivery ? t('bookingCard.scheduleDelivery', { time: booking.time }) : t('bookingCard.schedulePickup', { time: booking.time }))
    : booking.time;
  const detailsPress = onDetailsPress ?? onPress;

  useEffect(() => {
    const intervalId = setInterval(() => setNowMs(Date.now()), TIMER_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <View
      style={{
        backgroundColor: cardSurface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: softenedChrome ? 'rgba(255,255,255,0.03)' : colors.border.subtle,
        marginBottom: spacing.md,
        overflow: 'hidden',
        shadowColor: '#0f172a',
        shadowOpacity: softenedChrome ? 0.02 : 0.06,
        shadowRadius: softenedChrome ? 8 : 16,
        shadowOffset: { width: 0, height: softenedChrome ? 3 : 8 },
        elevation: softenedChrome ? 0 : 2,
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 5,
          backgroundColor: urgency.rail,
        }}
      />

      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          paddingHorizontal: spacing.lg,
          paddingTop: useCompactLayout ? spacing.md : spacing.lg,
          paddingBottom: useCompactLayout ? spacing.sm : spacing.md,
          marginLeft: 5,
          backgroundColor: pressed ? colors.bg.elevated : cardSurface,
        })}
      >
        {!hideStatusTags ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: spacing.sm,
            }}
          >
            <Badge label={urgency.label} bg={urgency.chipBg} fg={urgency.chipFg} />
            <View style={{ alignItems: 'flex-end', flexShrink: 1, marginLeft: spacing.sm }}>
              <Text
                numberOfLines={1}
                style={{
                  color: colors.text.muted,
                  fontFamily: fonts.bodySemiBold,
                  fontSize: fontSize.sm,
                }}
              >
                {formatRelative(booking.createdAt)}
              </Text>
              {timerLabel ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.text.primary,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.sm,
                    marginTop: 2,
                  }}
                >
                  {timerLabel}
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          useCompactLayout ? null : (
            <View style={{ alignItems: 'flex-end', marginBottom: spacing.sm }}>
              <Text
                numberOfLines={1}
                style={{
                  color: colors.text.muted,
                  fontFamily: fonts.bodySemiBold,
                  fontSize: fontSize.sm,
                }}
              >
                {formatRelative(booking.createdAt)}
              </Text>
              {timerLabel ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: timerColor,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.sm,
                    marginTop: 2,
                  }}
                >
                  {timerLabel}
                </Text>
              ) : null}
            </View>
          )
        )}

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: useCompactLayout ? 4 : 6 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: colors.text.primary,
                  fontFamily: fonts.bodyBold,
                  fontSize: useCompactLayout ? fontSize.lg : fontSize.xl,
                  flexShrink: 1,
                }}
              >
                {booking.guest?.name ?? t('common.walkIn')}
              </Text>
              {noShowCount > 0 ? <AlertTriangle color={colors.accent.red} size={16} /> : null}
              {!hideStatusTags ? <Badge label={status.label} bg={status.bg} fg={status.fg} /> : null}
              {!hideStatusTags ? <Badge label={getSourceLabel(booking.source)} bg={sourceColor.bg} fg={sourceColor.fg} /> : null}
              {isScheduledOrder && !useCompactLayout ? <Badge label={t('bookingCard.urgency.scheduled')} bg={colors.accent.violetDim} fg={colors.accent.violet} /> : null}
              {noShowCount > 0 ? (
                <Badge
                  label={t('common.noShowCount', { count: noShowCount })}
                  bg={colors.accent.redDim}
                  fg={colors.accent.red}
                />
              ) : null}
            </View>

            {useCompactLayout ? null : (
              <Text
                style={{
                  color: colors.text.primary,
                  fontFamily: fonts.bodyBold,
                  fontSize: fontSize.md,
                  marginBottom: spacing.sm,
                }}
              >
                {summaryLabel}
              </Text>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              {useCompactLayout ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: colors.text.secondary,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.sm,
                  }}
                >
                  {summaryLabel}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: isCollection ? 7 : 5,
                  marginTop: isCollection ? 3 : 0,
                }}
              >
                {isDelivery ? (
                  <Bike color={colors.accent.blue} size={19} />
                ) : isScheduledOrder ? (
                  <CalendarClock color={colors.accent.violet} size={19} />
                ) : isCollection ? (
                  <PackageCheck color={colors.accent.amber} size={19} />
                ) : (
                  <Clock3 color={colors.text.muted} size={14} />
                )}
                <Text
                  style={{
                    color: isCollection ? colors.text.primary : colors.text.secondary,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: isCollection ? fontSize.md : fontSize.sm,
                  }}
                >
                  {scheduleLabel}
                </Text>
              </View>
              {!isCollection ? (
                <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
                  {formatDate(booking.date)}
                </Text>
              ) : null}
              {!isCollection && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Users color={colors.text.muted} size={14} />
                  <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                    {booking.people}
                  </Text>
                </View>
              )}
              {!!tableNames && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <MapPin color={colors.text.muted} size={14} />
                  <Text
                    numberOfLines={1}
                    style={{ color: colors.text.secondary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm, maxWidth: 180 }}
                  >
                    {tableNames}
                  </Text>
                </View>
              )}
            </View>

            {useCompactLayout && timerLabel ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  alignSelf: 'flex-start',
                  borderRadius: 999,
                  backgroundColor: timerBg,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 5,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: timerColor,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.sm,
                  }}
                >
                  {timerLabel}
                </Text>
              </View>
            ) : null}

            {isCollection && booking.guest?.phone && !useCompactLayout ? (
              <Text
                style={{
                  marginTop: spacing.sm,
                  color: colors.text.primary,
                  fontFamily: fonts.bodyBold,
                  fontSize: fontSize.md,
                }}
              >
                {booking.guest.phone}
              </Text>
            ) : null}

            {note ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor: colors.bg.elevated,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.sm,
                }}
              >
                <Text
                  numberOfLines={useCompactLayout ? 1 : 2}
                  style={{
                    color: colors.text.secondary,
                    fontFamily: fonts.bodyMedium,
                    fontSize: fontSize.sm,
                    lineHeight: 20,
                  }}
                >
                  {note}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingBottom: useCompactLayout ? spacing.md : spacing.lg,
          paddingTop: 2,
          marginLeft: 5,
        }}
      >
        {primaryAction && primaryActionLabel ? (
          <View
            style={{
              borderRadius: radius.md,
              backgroundColor: useCompactLayout ? 'transparent' : colors.bg.elevated,
              padding: useCompactLayout ? 0 : spacing.sm,
              marginBottom: spacing.sm,
            }}
          >
            <Button
              size={useCompactLayout ? 'md' : 'lg'}
              variant={primaryAction.variant ?? 'primary'}
              fullWidth
              loading={primaryAction.loading}
              onPress={primaryAction.onPress}
            >
              {primaryActionLabel}
            </Button>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {secondaryAction ? (
            <View style={{ flex: 1 }}>
              <Button
                size="md"
                variant={secondaryAction.variant ?? 'secondary'}
                loading={secondaryAction.loading}
                fullWidth
                onPress={secondaryAction.onPress}
              >
                {secondaryAction.label}
              </Button>
            </View>
          ) : null}

          {onCallPress ? (
            <Pressable
              onPress={onCallPress}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: radius.lg,
                backgroundColor: pressed ? colors.bg.overlay : colors.bg.elevated,
                alignItems: 'center',
                justifyContent: 'center',
              })}
            >
              <Phone color={colors.text.primary} size={17} />
            </Pressable>
          ) : null}

          {onHistoryPress ? (
            <Button size="md" variant="ghost" onPress={onHistoryPress} style={{ borderRadius: radius.lg }}>
              {t('common.history')}
            </Button>
          ) : null}

          {!useCompactLayout || onDetailsPress ? (
            <Button size="md" variant="ghost" onPress={detailsPress} style={{ borderRadius: radius.lg }}>
              {t('common.details')}
            </Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function sameAction(prev?: CardAction, next?: CardAction) {
  return (
    prev?.label === next?.label &&
    prev?.loading === next?.loading &&
    prev?.variant === next?.variant &&
    (!!prev === !!next)
  );
}

export const BookingCard = memo(BookingCardInner, (prev, next) => {
  return (
    prev.booking === next.booking &&
    prev.noShowCount === next.noShowCount &&
    prev.hideStatusTags === next.hideStatusTags &&
    prev.compactOrder === next.compactOrder &&
    sameAction(prev.primaryAction, next.primaryAction) &&
    sameAction(prev.secondaryAction, next.secondaryAction) &&
    (!!prev.onCallPress === !!next.onCallPress) &&
    (!!prev.onHistoryPress === !!next.onHistoryPress) &&
    (!!prev.onDetailsPress === !!next.onDetailsPress)
  );
});
