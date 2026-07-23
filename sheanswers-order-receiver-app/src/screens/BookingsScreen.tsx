import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, RefreshControl, Text, View } from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from 'lucide-react-native';
import { useIsFocused } from '@react-navigation/native';
import { Screen } from '../components/ui/Screen';
import { BookingCard } from '../components/BookingCard';
import { EmptyState } from '../components/ui/EmptyState';
import { QueueHeader } from '../components/queue/QueueHeader';
import { colors, fonts, fontSize, spacing } from '../theme/tokens';
import { useReservations, useUpdateStatus } from '../lib/hooks/useBookings';
import { useCustomerProfiles } from '../lib/hooks/useCustomers';
import { useNewItemAlert } from '../lib/hooks/useNewItemAlert';
import { getStatusActions } from '../lib/format/booking';
import { getProfileNoShowCount, guestKey } from '../lib/customers';
import { useRealtimeStore } from '../lib/realtime/store';
import type { Booking } from '../types/booking';
import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';

interface Props {
  navigation: NavigationProp<RootStackParamList>;
}

type QueueFilterKey = 'all' | 'new' | 'active' | 'done' | 'no_show' | 'canceled';

function matchesFilter(booking: Booking, filter: QueueFilterKey) {
  if (filter === 'all') return true;
  if (filter === 'new') return booking.status === 'request' || booking.status === 'waitlist';
  if (filter === 'active') {
    return booking.status === 'approved' || booking.status === 'arrived' || booking.status === 'seated';
  }
  if (filter === 'no_show') return booking.status === 'no_show';
  if (filter === 'canceled') return booking.status === 'canceled';
  return booking.status === 'left';
}

function actionVariant(variant: 'primary' | 'danger' | 'default') {
  if (variant === 'primary') return 'primary';
  if (variant === 'danger') return 'danger';
  return 'secondary';
}

export function BookingsScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  const { data, isLoading, isRefetching, refetch } = useReservations(isFocused);
  const { data: customerData } = useCustomerProfiles();
  const updateStatus = useUpdateStatus();
  const socketConnected = useRealtimeStore((s) => s.socketConnected);
  useNewItemAlert(data, { isCollection: false });
  const bottomContentInset = useBottomTabBarHeight() + spacing.xl;
  const [filter, setFilter] = useState<QueueFilterKey>('new');
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const refreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bookings = data ?? [];
  const counts = useMemo(
    () => ({
      all: bookings.length,
      new: bookings.filter((booking) => matchesFilter(booking, 'new')).length,
      active: bookings.filter((booking) => matchesFilter(booking, 'active')).length,
      done: bookings.filter((booking) => matchesFilter(booking, 'done')).length,
      no_show: bookings.filter((booking) => matchesFilter(booking, 'no_show')).length,
      canceled: bookings.filter((booking) => matchesFilter(booking, 'canceled')).length,
    }),
    [bookings],
  );
  const filteredBookings = useMemo(
    () => bookings.filter((booking) => matchesFilter(booking, filter)),
    [bookings, filter],
  );

  const filters = [
    { key: 'new', label: t('bookings.filters.needsAction'), count: counts.new },
    { key: 'active', label: t('bookings.filters.live'), count: counts.active },
    { key: 'all', label: t('bookings.filters.all'), count: counts.all },
    { key: 'done', label: t('bookings.filters.done'), count: counts.done },
    { key: 'no_show', label: t('bookings.filters.noShow'), count: counts.no_show },
    { key: 'canceled', label: t('bookings.filters.canceled'), count: counts.canceled },
  ] as const;

  useEffect(() => () => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
  }, []);

  const handleRefresh = useCallback(() => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    setManualRefreshing(true);
    refreshTimeoutRef.current = setTimeout(() => setManualRefreshing(false), 25_000);
    void refetch().finally(() => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
        refreshTimeoutRef.current = null;
      }
      setManualRefreshing(false);
    });
  }, [refetch]);

  if (isLoading && !data) {
    return (
      <Screen edges={['top']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent.amber} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top']}>
      <FlatList<Booking>
        data={filteredBookings}
        keyExtractor={(booking) => booking.documentId}
        renderItem={({ item }) => {
          const actions = getStatusActions(item);
          const primaryAction = actions[0];
          const secondaryAction = actions[1];
          const noShowCount = getProfileNoShowCount(customerData?.profileMap.get(guestKey(item)), item.documentId);

          return (
            <BookingCard
              booking={item}
              onPress={() => navigation.navigate('BookingDetail', { documentId: item.documentId })}
              noShowCount={noShowCount}
              onHistoryPress={
                noShowCount > 0
                  ? () => navigation.navigate('Tabs', { screen: 'Customers', params: { guestKey: guestKey(item) } })
                  : undefined
              }
              onCallPress={
                item.guest?.phone
                  ? () => Linking.openURL(`tel:${item.guest?.phone}`)
                  : undefined
              }
              primaryAction={
                primaryAction
                  ? {
                      label: primaryAction.label,
                      variant: actionVariant(primaryAction.variant),
                      loading: pendingAction === `${item.documentId}:${primaryAction.targetStatus}`,
                      onPress: () => {
                        setPendingAction(`${item.documentId}:${primaryAction.targetStatus}`);
                        updateStatus.mutate(
                          { documentId: item.documentId, status: primaryAction.targetStatus, booking: item },
                          { onSettled: () => setPendingAction(null) },
                        );
                      },
                    }
                  : undefined
              }
              secondaryAction={
                secondaryAction
                  ? {
                      label: secondaryAction.label,
                      variant: actionVariant(secondaryAction.variant),
                      loading: pendingAction === `${item.documentId}:${secondaryAction.targetStatus}`,
                      onPress: () => {
                        setPendingAction(`${item.documentId}:${secondaryAction.targetStatus}`);
                        updateStatus.mutate(
                          { documentId: item.documentId, status: secondaryAction.targetStatus, booking: item },
                          { onSettled: () => setPendingAction(null) },
                        );
                      },
                    }
                  : undefined
              }
            />
          );
        }}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: bottomContentInset,
          flexGrow: 1,
        }}
        ListHeaderComponent={
          <QueueHeader
            title={t('bookings.header.title')}
            subtitle={t('bookings.header.subtitle')}
            socketConnected={socketConnected}
            stats={[
              { label: t('bookings.stats.needsAction'), value: counts.new, tone: 'danger' },
              { label: t('bookings.stats.inService'), value: bookings.filter((b) => b.status === 'arrived' || b.status === 'seated').length, tone: 'success' },
              { label: t('bookings.stats.noShows'), value: counts.no_show, tone: 'danger' },
            ]}
            filters={filters.map((item) => ({ ...item }))}
            activeFilter={filter}
            onFilterPress={(key) => setFilter(key as QueueFilterKey)}
          />
        }
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: 'center', paddingBottom: spacing['2xl'] }}>
            <EmptyState
              icon={<CalendarClock color={colors.text.muted} size={36} />}
              title={filter === 'all' ? t('bookings.empty.noBookings') : t('bookings.empty.nothingInLane')}
              description={
                filter === 'all'
                  ? t('bookings.empty.noBookingsDesc')
                  : filter === 'no_show'
                    ? t('bookings.empty.noShowDesc')
                  : filter === 'canceled'
                    ? t('bookings.empty.canceledDesc')
                  : t('bookings.empty.tryAnother')
              }
            />
          </View>
        }
        ListFooterComponent={
          filteredBookings.length > 0 ? (
            <Text
              style={{
                color: colors.text.muted,
                fontFamily: fonts.body,
                fontSize: fontSize.xs,
                textAlign: 'center',
                paddingTop: spacing.sm,
              }}
            >
              {t('bookings.footer', { count: filteredBookings.length })}
            </Text>
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing || isRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.accent.amber}
          />
        }
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        updateCellsBatchingPeriod={80}
        removeClippedSubviews
        scrollIndicatorInsets={{ bottom: bottomContentInset }}
      />
    </Screen>
  );
}
