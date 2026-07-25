import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, X } from 'lucide-react-native';
import { addMinutes, format } from 'date-fns';
import { Button } from './ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useAuthStore } from '../lib/store/authStore';
import { formatMoney } from '../lib/format/currency';
import { formatSelectedOrderOptions } from '../lib/format/orderOptions';
import { getPickupDate, isScheduledCollectionOrder } from '../lib/orders/queue';
import type { Booking } from '../types/booking';

const MIN_MINUTES = 1;
const MAX_MINUTES = 240;
const DEFAULT_MINUTES = 20;

function selectedOptionTotal(selectedOptions: unknown): number {
  if (!Array.isArray(selectedOptions)) return 0;
  return selectedOptions.reduce((sum, option: any) => {
    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const priceDelta = Number(option?.priceDelta ?? 0);
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0);
  }, 0);
}

function preOrderItemUnitPrice(item: { menuItem?: { basePrice?: number }; selectedOptions?: unknown }) {
  return Number(item.menuItem?.basePrice ?? 0) + selectedOptionTotal(item.selectedOptions);
}

function formatSelectedOptionLinesWithPrices(selectedOptions: unknown, currency: string): string[] {
  const lines = formatSelectedOrderOptions(selectedOptions);
  if (!Array.isArray(selectedOptions)) return lines;

  return lines.map((line, index) => {
    const option: any = selectedOptions[index];
    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const priceDelta = Number(option?.priceDelta ?? 0);
    if (!Number.isFinite(priceDelta) || priceDelta === 0) return line;
    return `${line} ${priceDelta > 0 ? '+' : ''}${formatMoney(priceDelta * quantity, currency)}`;
  });
}

export interface OrderApprovalPayload {
  estimatedReadyMinutes?: number;
  readyDate?: string;
  readyTime?: string;
}

interface Props {
  visible: boolean;
  booking: Booking | null;
  loading?: boolean;
  onAccept: (payload: OrderApprovalPayload) => void;
  onDecline: () => void;
  onClose: () => void;
}

function PriceRow({ label, value, emphasized = false }: { label: string; value: string; emphasized?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
      <Text
        style={{
          color: emphasized ? colors.text.primary : colors.text.secondary,
          fontFamily: emphasized ? fonts.bodySemiBold : fonts.body,
          fontSize: emphasized ? fontSize.md : fontSize.sm,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: colors.text.primary,
          fontFamily: emphasized ? fonts.bodyBold : fonts.bodySemiBold,
          fontSize: emphasized ? fontSize.lg : fontSize.sm,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function TimeAdjustButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        borderRadius: radius.lg,
        backgroundColor: pressed ? colors.bg.overlay : colors.bg.surface,
        borderWidth: 1,
        borderColor: colors.border.subtle,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Text
        style={{
          color: colors.text.primary,
          fontFamily: fonts.bodyBold,
          fontSize: fontSize.md,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function OrderApprovalModal({ visible, booking, loading, onAccept, onDecline, onClose }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES);
  const [scheduledReadyAt, setScheduledReadyAt] = useState(() => new Date());
  const currency = useAuthStore((s) => s.restaurantCurrency) ?? 'EUR';

  useEffect(() => {
    if (visible) {
      setMinutes(booking?.estimatedReadyMinutes ?? DEFAULT_MINUTES);
      setScheduledReadyAt(booking ? getPickupDate(booking) ?? new Date() : new Date());
    }
  }, [visible, booking?.documentId, booking?.estimatedReadyMinutes]);

  if (!booking) return null;

  const isScheduledOrder = isScheduledCollectionOrder(booking);
  const requestedReadyAt = getPickupDate(booking);
  const items = booking.preOrderItems ?? [];
  const subtotal = items.reduce((acc, item) => {
    return acc + preOrderItemUnitPrice(item) * (item.quantity ?? 1);
  }, 0);
  const deliveryFee = Math.max(0, Number(booking.deliveryFee ?? 0) || 0);
  const deliveryDistanceKm = Math.max(0, Number(booking.deliveryDistanceKm ?? 0) || 0);
  const grandTotal = subtotal + deliveryFee;

  const decrement = () => setMinutes((current) => Math.max(MIN_MINUTES, current - 1));
  const increment = () => setMinutes((current) => Math.min(MAX_MINUTES, current + 1));
  const adjustScheduledReadyAt = (deltaMinutes: number) => {
    setScheduledReadyAt((current) => addMinutes(current, deltaMinutes));
  };
  const scheduledReadyDate = format(scheduledReadyAt, 'yyyy-MM-dd');
  const scheduledReadyTime = format(scheduledReadyAt, 'HH:mm');
  const scheduledReadyLabel = format(scheduledReadyAt, 'EEE d MMM HH:mm');
  const requestedReadyLabel = requestedReadyAt
    ? format(requestedReadyAt, 'EEE d MMM HH:mm')
    : `${booking.date} ${booking.time}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.55)',
          justifyContent: 'flex-end',
        }}
      >
        <View
          style={{
            backgroundColor: colors.bg.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            paddingBottom: spacing.xl + insets.bottom,
            maxHeight: '92%',
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 42,
              height: 4,
              borderRadius: 99,
              backgroundColor: colors.border.default,
              marginBottom: spacing.md,
            }}
          />

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: spacing.md,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: colors.text.primary,
                  fontFamily: fonts.bodyBold,
                  fontSize: fontSize.xl,
                }}
              >
                {booking.guest?.name ?? t('common.walkIn')}
              </Text>
              <Text
                style={{
                  color: colors.text.secondary,
                  fontFamily: fonts.body,
                  fontSize: fontSize.sm,
                  marginTop: 2,
                }}
              >
                {t('orderModal.summary', { time: booking.time, itemsLabel: t('common.itemsCount', { count: items.length }) })}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <X color={colors.text.secondary} size={22} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {isScheduledOrder ? (
              <>
                <Text
                  style={{
                    color: colors.text.muted,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: fontSize.xs,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    marginBottom: spacing.sm,
                  }}
                >
                  {t('orderModal.readyAt')}
                </Text>
                <View
                  style={{
                    backgroundColor: colors.bg.elevated,
                    borderRadius: radius.lg,
                    padding: spacing.md,
                    marginBottom: spacing.lg,
                    gap: spacing.md,
                  }}
                >
                  <View>
                    <Text
                      style={{
                        color: colors.text.muted,
                        fontFamily: fonts.bodySemiBold,
                        fontSize: fontSize.xs,
                        textTransform: 'uppercase',
                        letterSpacing: 0.6,
                        marginBottom: 4,
                      }}
                    >
                      {t('orderModal.customerRequested')}
                    </Text>
                    <Text
                      style={{
                        color: colors.text.secondary,
                        fontFamily: fonts.bodySemiBold,
                        fontSize: fontSize.md,
                      }}
                    >
                      {requestedReadyLabel}
                    </Text>
                  </View>

                  <View style={{ alignItems: 'center' }}>
                    <Text
                      style={{
                        color: colors.text.primary,
                        fontFamily: fonts.bodyBold,
                        fontSize: fontSize['2xl'],
                        textAlign: 'center',
                      }}
                    >
                      {scheduledReadyLabel}
                    </Text>
                  </View>

                  <View style={{ gap: spacing.sm }}>
                    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                      <TimeAdjustButton label="-1h" onPress={() => adjustScheduledReadyAt(-60)} />
                      <TimeAdjustButton label="+1h" onPress={() => adjustScheduledReadyAt(60)} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                      <TimeAdjustButton label="-5m" onPress={() => adjustScheduledReadyAt(-5)} />
                      <TimeAdjustButton label="+5m" onPress={() => adjustScheduledReadyAt(5)} />
                    </View>
                  </View>
                </View>
              </>
            ) : (
              <>
                <Text
                  style={{
                    color: colors.text.muted,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: fontSize.xs,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    marginBottom: spacing.sm,
                  }}
                >
                  {t('orderModal.readyIn')}
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: colors.bg.elevated,
                    borderRadius: radius.lg,
                    paddingVertical: spacing.md,
                    paddingHorizontal: spacing.lg,
                    marginBottom: spacing.lg,
                  }}
                >
                  <Pressable
                    onPress={decrement}
                    disabled={minutes <= MIN_MINUTES}
                    style={({ pressed }) => ({
                      width: 56,
                      height: 56,
                      borderRadius: 999,
                      backgroundColor:
                        minutes <= MIN_MINUTES
                          ? colors.bg.base
                          : pressed
                            ? colors.bg.overlay
                            : colors.bg.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: minutes <= MIN_MINUTES ? 0.4 : 1,
                    })}
                  >
                    <Minus color={colors.text.primary} size={24} />
                  </Pressable>

                  <View style={{ alignItems: 'center' }}>
                    <Text
                      style={{
                        color: colors.text.primary,
                        fontFamily: fonts.bodyBold,
                        fontSize: 48,
                        lineHeight: 52,
                      }}
                    >
                      {minutes}
                    </Text>
                    <Text
                      style={{
                        color: colors.text.muted,
                        fontFamily: fonts.bodySemiBold,
                        fontSize: fontSize.sm,
                        marginTop: 2,
                      }}
                    >
                      {t('common.minutesShort')}
                    </Text>
                  </View>

                  <Pressable
                    onPress={increment}
                    disabled={minutes >= MAX_MINUTES}
                    style={({ pressed }) => ({
                      width: 56,
                      height: 56,
                      borderRadius: 999,
                      backgroundColor:
                        minutes >= MAX_MINUTES
                          ? colors.bg.base
                          : pressed
                            ? colors.bg.overlay
                            : colors.bg.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: minutes >= MAX_MINUTES ? 0.4 : 1,
                    })}
                  >
                    <Plus color={colors.text.primary} size={24} />
                  </Pressable>
                </View>
              </>
            )}

            {items.length > 0 ? (
              <>
                <Text
                  style={{
                    color: colors.text.muted,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: fontSize.xs,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    marginBottom: spacing.sm,
                  }}
                >
                  {t('orderModal.order')}
                </Text>
                <View
                  style={{
                    backgroundColor: colors.bg.elevated,
                    borderRadius: radius.lg,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    marginBottom: spacing.md,
                  }}
                >
                  {items.map((item, index) => {
                    const quantity = item.quantity ?? 1;
                    const basePrice = Number(item.menuItem?.basePrice ?? 0);
                    const baseLineTotal = basePrice * quantity;
                    const selectedOptionLines = formatSelectedOptionLinesWithPrices(item.selectedOptions, currency);

                    return (
                      <View
                        key={item.documentId ?? index}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: spacing.md,
                          paddingVertical: spacing.sm,
                          borderTopWidth: index === 0 ? 0 : 1,
                          borderTopColor: colors.border.subtle,
                        }}
                      >
                        <Text
                          style={{
                            color: colors.accent.amber,
                            fontFamily: fonts.bodyBold,
                            fontSize: 32,
                            minWidth: 56,
                          }}
                        >
                          {item.quantity}x
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              color: colors.text.primary,
                              fontFamily: fonts.bodySemiBold,
                              fontSize: fontSize.md,
                            }}
                          >
                            {item.menuItem?.name ?? t('orderModal.unknown')}
                          </Text>
                          {selectedOptionLines.map((optionLine, optionIndex) => (
                            <Text
                              key={`${optionLine}-${optionIndex}`}
                              style={{
                                color: colors.text.secondary,
                                fontFamily: fonts.body,
                                fontSize: fontSize.sm,
                                marginTop: 2,
                              }}
                            >
                              - {optionLine}
                            </Text>
                          ))}
                          {basePrice > 0 ? (
                            <Text
                              style={{
                                color: colors.text.muted,
                                fontFamily: fonts.body,
                                fontSize: fontSize.sm,
                                marginTop: 2,
                              }}
                            >
                              {t('orderModal.pricePer', { price: formatMoney(basePrice, currency) })}
                            </Text>
                          ) : null}
                          {item.notes ? (
                            <Text
                              style={{
                                color: colors.text.secondary,
                                fontFamily: fonts.body,
                                fontSize: fontSize.md,
                                lineHeight: 24,
                                marginTop: 6,
                                fontStyle: 'italic',
                              }}
                            >
                              {item.notes}
                            </Text>
                          ) : null}
                        </View>
                        {baseLineTotal > 0 ? (
                          <Text
                            style={{
                              color: colors.text.primary,
                              fontFamily: fonts.bodyBold,
                              fontSize: fontSize.md,
                            }}
                          >
                            {formatMoney(baseLineTotal, currency)}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                  {subtotal > 0 ? (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: colors.border.default,
                        paddingTop: spacing.sm,
                        marginTop: spacing.xs,
                        gap: spacing.xs,
                      }}
                    >
                      <PriceRow label={t('orderModal.subtotal')} value={formatMoney(subtotal, currency)} />
                      {deliveryFee > 0 ? (
                        <PriceRow
                          label={`${t('orderModal.deliveryFee')}${deliveryDistanceKm > 0 ? ` (${deliveryDistanceKm.toFixed(2)} km)` : ''}`}
                          value={formatMoney(deliveryFee, currency)}
                        />
                      ) : null}
                      <PriceRow label={t('orderModal.total')} value={formatMoney(grandTotal, currency)} emphasized />
                    </View>
                  ) : null}
                </View>
              </>
            ) : null}

            {booking.comment ? (
              <View
                style={{
                  backgroundColor: colors.bg.elevated,
                  borderRadius: radius.md,
                  padding: spacing.sm,
                  marginBottom: spacing.md,
                }}
              >
                <Text
                  style={{
                    color: colors.text.muted,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: fontSize.xs,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    marginBottom: 4,
                  }}
                >
                  {t('orderModal.customerNote')}
                </Text>
                <Text
                  style={{
                    color: colors.text.primary,
                    fontFamily: fonts.body,
                    fontSize: fontSize.md,
                    lineHeight: 24,
                  }}
                >
                  {booking.comment}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={{
              flexDirection: 'row',
              gap: spacing.sm,
              marginTop: spacing.md,
            }}
          >
            <View style={{ flex: 1 }}>
              <Button size="lg" variant="danger" fullWidth onPress={onDecline} disabled={loading}>
                {t('common.decline')}
              </Button>
            </View>
            <View style={{ flex: 2 }}>
              <Button
                size="lg"
                variant="success"
                fullWidth
                loading={loading}
                onPress={() =>
                  onAccept(
                    isScheduledOrder
                      ? { readyDate: scheduledReadyDate, readyTime: scheduledReadyTime }
                      : { estimatedReadyMinutes: minutes },
                  )
                }
              >
                {isScheduledOrder
                  ? t('orderModal.acceptForTime', { time: scheduledReadyTime })
                  : t('orderModal.acceptWithMinutes', { minutes })}
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
