import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Calendar, Clock3, Mail, MapPin, Phone, Users } from 'lucide-react-native';
import type { RouteProp } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { Screen } from '../components/ui/Screen';
import { Card } from '../components/ui/Card';
import { Button, type ButtonVariant } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { colors, fonts, fontSize, spacing } from '../theme/tokens';
import { useBooking, useUpdateStatus } from '../lib/hooks/useBookings';
import { useCustomerProfiles } from '../lib/hooks/useCustomers';
import { getStatusActions, getStatusVisuals, getSourceColor, getSourceLabel, isDeliveryOrder } from '../lib/format/booking';
import { isOrderBooking } from '../lib/format/bookingSemantics';
import { getProfileNoShowCount, guestKey } from '../lib/customers';
import { formatDate, formatRelative } from '../lib/format/date';
import { printReceipt } from '../lib/printer';
import { buildReceipt } from '../lib/format/receipt';
import { formatSelectedOrderOptions } from '../lib/format/orderOptions';
import { useAuthStore } from '../lib/store/authStore';
import { useSettingsStore } from '../lib/store/settingsStore';
import type { RootStackParamList } from '../navigation/types';

interface Props {
  route: RouteProp<RootStackParamList, 'BookingDetail'>;
  navigation: NavigationProp<RootStackParamList>;
}

function actionVariant(
  action: { variant: 'primary' | 'danger' | 'default'; targetStatus: string },
): ButtonVariant {
  if (action.variant === 'danger') return 'danger';

  switch (action.targetStatus) {
    case 'approved':
      return 'primary';
    case 'arrived':
      return 'success';
    case 'in_delivery':
      return 'violet';
    case 'left':
      return 'info';
    default:
      return action.variant === 'primary' ? 'primary' : 'secondary';
  }
}

export function RequestDetailScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { documentId } = route.params;
  const { data: booking, isLoading } = useBooking(documentId);
  const { data: customerData } = useCustomerProfiles();
  const updateStatus = useUpdateStatus();
  const restaurantName = useAuthStore((s) => s.restaurantName) ?? t('common.restaurant');
  const restaurantCurrency = useAuthStore((s) => s.restaurantCurrency) ?? 'EUR';
  const ticketLogoUrl = useAuthStore((s) => s.ticketLogoUrl);
  const printEstimatedReadyTime = useSettingsStore((s) => s.printEstimatedReadyTime);

  if (isLoading || !booking) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent.amber} />
        </View>
      </Screen>
    );
  }

  const status = getStatusVisuals(booking.status, booking.source, booking.metadata, booking.fulfillmentMethod);
  const sourceColor = getSourceColor(booking.source);
  const isCollection = isOrderBooking(booking);
  const isDelivery = isDeliveryOrder(booking);
  const actions = getStatusActions(booking);
  const tableNames = (booking.bookingTables ?? []).map((table) => table.name).join(', ');
  const noShowCount = getProfileNoShowCount(customerData?.profileMap.get(guestKey(booking)), booking.documentId);

  const handleReprint = async () => {
    await printReceipt(buildReceipt(booking, restaurantName, ticketLogoUrl, restaurantCurrency, {
      printEstimatedReadyTime,
    }));
  };

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing.md,
          backgroundColor: colors.bg.base,
        }}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            backgroundColor: colors.bg.surface,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: colors.border.subtle,
          }}
        >
          <ArrowLeft color={colors.text.primary} size={20} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text.muted, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
            {isCollection ? (isDelivery ? t('requestDetail.lane.delivery') : t('requestDetail.lane.collection')) : t('requestDetail.lane.table')}
          </Text>
          <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize['2xl'] }}>
            {booking.guest?.name ?? t('common.walkIn')}
          </Text>
        </View>

        <Badge label={status.label} bg={status.bg} fg={status.fg} size="md" />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing['2xl'],
          gap: spacing.md,
        }}
      >
        <Card padding={spacing.lg}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md }}>
            <View>
              <Text style={{ color: colors.text.muted, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
                {t('requestDetail.createdAgo', { ago: formatRelative(booking.createdAt) })}
              </Text>
              <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize['2xl'], marginTop: 4 }}>
                {isCollection ? (isDelivery ? t('requestDetail.lanePrimary.delivery') : t('requestDetail.lanePrimary.pickup')) : t('requestDetail.lanePrimary.table')}
              </Text>
            </View>
            <Badge label={getSourceLabel(booking.source)} bg={sourceColor.bg} fg={sourceColor.fg} size="md" />
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <MetaChip icon={<Calendar color={colors.text.muted} size={14} />} label={formatDate(booking.date)} />
            <MetaChip icon={<Clock3 color={colors.text.muted} size={14} />} label={booking.time} />
            {!isCollection ? (
              <MetaChip
                icon={<Users color={colors.text.muted} size={14} />}
                label={t('common.guestCount', { count: booking.people })}
              />
            ) : null}
            {!isCollection && booking.duration > 0 ? (
              <MetaChip icon={<Clock3 color={colors.text.muted} size={14} />} label={`${booking.duration} ${t('common.minutes')}`} />
            ) : null}
            {tableNames ? (
              <MetaChip icon={<MapPin color={colors.text.muted} size={14} />} label={tableNames} />
            ) : null}
          </View>
        </Card>

        {(booking.guest?.phone || booking.guest?.email) && (
          <Card>
            <SectionTitle>{t('requestDetail.contact')}</SectionTitle>
            {booking.guest?.phone ? (
              <ActionRow
                icon={<Phone color={colors.accent.blue} size={16} />}
                label={t('common.phone')}
                value={booking.guest.phone}
                actionLabel={t('common.call')}
                onPress={() => Linking.openURL(`tel:${booking.guest?.phone}`)}
              />
            ) : null}
            {booking.guest?.email ? (
              <ActionRow
                icon={<Mail color={colors.accent.blue} size={16} />}
                label={t('common.email')}
                value={booking.guest.email}
                actionLabel={t('common.email')}
                onPress={() => Linking.openURL(`mailto:${booking.guest?.email}`)}
              />
            ) : null}
            {noShowCount > 0 ? (
              <View
                style={{
                  marginTop: spacing.sm,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: colors.accent.red,
                  backgroundColor: colors.accent.redDim,
                  padding: spacing.md,
                }}
              >
                <Text style={{ color: colors.accent.red, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                  {t('requestDetail.noShowWarning', { count: noShowCount })}
                </Text>
                <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.xs, marginTop: 4 }}>
                  {t('requestDetail.noShowWarningDesc')}
                </Text>
                <View style={{ marginTop: spacing.sm }}>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => navigation.navigate('Tabs', { screen: 'Customers', params: { guestKey: guestKey(booking) } })}
                  >
                    {t('requestDetail.checkHistory')}
                  </Button>
                </View>
              </View>
            ) : null}
          </Card>
        )}

        {(booking.preOrderItems?.length ?? 0) > 0 && (
          <Card>
            <SectionTitle>{t('requestDetail.items')}</SectionTitle>
            {booking.preOrderItems!.map((item, index) => {
              const selectedOptionLines = formatSelectedOrderOptions(item.selectedOptions);

              return (
                <View
                  key={item.documentId ?? index}
                  style={{
                    flexDirection: 'row',
                    gap: spacing.sm,
                    paddingVertical: spacing.sm,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: colors.border.subtle,
                  }}
                >
                  <View
                    style={{
                      minWidth: 34,
                      height: 28,
                      borderRadius: 10,
                      backgroundColor: colors.accent.amberDim,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: colors.accent.amber, fontFamily: fonts.bodyBold, fontSize: fontSize.xs }}>
                      {item.quantity}x
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                      {item.menuItem?.name ?? t('requestDetail.unknownItem')}
                    </Text>
                    {selectedOptionLines.map((optionLine, optionIndex) => (
                      <Text
                        key={`${optionLine}-${optionIndex}`}
                        style={{
                          color: colors.text.secondary,
                          fontFamily: fonts.body,
                          fontSize: fontSize.xs,
                          marginTop: 4,
                          lineHeight: 18,
                        }}
                      >
                        - {optionLine}
                      </Text>
                    ))}
                    {item.notes ? (
                      <Text
                        style={{
                          color: colors.text.muted,
                          fontFamily: fonts.body,
                          fontSize: fontSize.md,
                          marginTop: 6,
                          lineHeight: 24,
                          fontStyle: 'italic',
                        }}
                      >
                        {item.notes}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        {booking.comment ? (
          <Card>
            <SectionTitle>{t('requestDetail.serviceNote')}</SectionTitle>
            <Text
              style={{
                color: colors.text.secondary,
                fontFamily: fonts.body,
                fontSize: fontSize.md,
                lineHeight: 24,
              }}
            >
              {booking.comment}
            </Text>
          </Card>
        ) : null}
      </ScrollView>

      <View
        style={{
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: spacing.md,
          borderTopWidth: 1,
          borderTopColor: colors.border.subtle,
          backgroundColor: colors.bg.surface,
        }}
      >
        <Button variant="ghost" fullWidth onPress={handleReprint}>
          {t('requestDetail.reprintReceipt')}
        </Button>

        {actions.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            {actions.map((action) => (
              <Button
                key={action.targetStatus}
                size="lg"
                fullWidth
                variant={actionVariant(action)}
                loading={updateStatus.isPending}
                onPress={() =>
                  updateStatus.mutate({
                    documentId: booking.documentId,
                    status: action.targetStatus,
                    booking,
                  })
                }
              >
                {action.label}
              </Button>
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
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
      {children}
    </Text>
  );
}

function MetaChip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.bg.elevated,
        borderRadius: 999,
        paddingVertical: 8,
        paddingHorizontal: 12,
      }}
    >
      {icon}
      <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.xs }}>
        {label}
      </Text>
    </View>
  );
}

function ActionRow({
  icon,
  label,
  value,
  actionLabel,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  actionLabel: string;
  onPress: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingVertical: spacing.sm,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: colors.bg.elevated,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text.muted, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
          {label}
        </Text>
        <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
          {value}
        </Text>
      </View>
      <Button size="sm" variant="ghost" onPress={onPress}>
        {actionLabel}
      </Button>
    </View>
  );
}
