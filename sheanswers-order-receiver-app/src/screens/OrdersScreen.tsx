import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, RefreshControl, SectionList, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Circle, ShoppingBag, Store } from 'lucide-react-native';
import { useIsFocused } from '@react-navigation/native';
import { Screen } from '../components/ui/Screen';
import { BookingCard } from '../components/BookingCard';
import { OrderApprovalModal, type OrderApprovalPayload } from '../components/OrderApprovalModal';
import { EmptyState } from '../components/ui/EmptyState';
import { Switch } from '../components/ui/Switch';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useOrders, useUpdateStatus } from '../lib/hooks/useBookings';
import { useCustomerProfiles } from '../lib/hooks/useCustomers';
import { useMyRestaurant, useUpdateRestaurant as useUpdateRestaurantSettings } from '../lib/hooks/useRestaurant';
import { useNewItemAlert } from '../lib/hooks/useNewItemAlert';
import { useRealtimeStore } from '../lib/realtime/store';
import { useSettingsStore, type OrderQueueFilter } from '../lib/store/settingsStore';
import { getProfileNoShowCount, guestKey } from '../lib/customers';
import { isDeliveryOrder } from '../lib/format/booking';
import { isOrderBooking } from '../lib/format/bookingSemantics';
import {
  getScheduledOrderLeadMinutes,
  isFutureScheduledOrder,
  isNowOrder,
} from '../lib/orders/queue';
import type { Booking, BookingStatus } from '../types/booking';
import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';

interface Props {
  navigation: NavigationProp<RootStackParamList>;
}

type OrdersTab = OrderQueueFilter;

interface GroupConfig {
  key: 'request' | 'approved' | 'arrived' | 'in_delivery' | 'left';
  status: BookingStatus;
  bg: string;
  fg: string;
}

interface GroupSection extends GroupConfig {
  title: string;
  data: Booking[];
  totalCount: number;
}

const GROUPS: GroupConfig[] = [
  { key: 'request', status: 'request', bg: colors.accent.greenDim, fg: colors.accent.green },
  { key: 'approved', status: 'approved', bg: colors.accent.amberDim, fg: colors.accent.amber },
  { key: 'arrived', status: 'arrived', bg: colors.accent.blueDim, fg: colors.accent.blue },
  { key: 'in_delivery', status: 'in_delivery', bg: colors.accent.blueDim, fg: colors.accent.blue },
  { key: 'left', status: 'left', bg: colors.accent.greenDim, fg: colors.accent.green },
];

function actionVariant(status: BookingStatus) {
  if (status === 'canceled') {
    return 'danger' as const;
  }

  switch (status) {
    case 'approved':
      return 'primary' as const;
    case 'arrived':
      return 'success' as const;
    case 'in_delivery':
      return 'info' as const;
    case 'left':
      return 'success' as const;
    default:
      return 'secondary' as const;
  }
}

function getCardActions(
  order: Booking,
  scheduledOnly: boolean,
  t: (k: string) => string,
) {
  if (scheduledOnly) {
    if (order.status === 'approved') {
      return [{ label: t('orders.actions.decline'), targetStatus: 'canceled' as const }];
    }

    return [];
  }

  switch (order.status) {
    case 'approved':
      return [
        isDeliveryOrder(order)
          ? { label: t('orders.actions.inDelivery'), targetStatus: 'in_delivery' as const }
          : { label: t('orders.actions.ready'), targetStatus: 'arrived' as const },
      ];
    case 'arrived':
      return isDeliveryOrder(order)
        ? [{ label: t('orders.actions.inDelivery'), targetStatus: 'in_delivery' as const }]
        : [{ label: t('orders.actions.collected'), targetStatus: 'left' as const }];
    case 'in_delivery':
      return [{ label: t('orders.actions.delivered'), targetStatus: 'left' as const }];
    default:
      return [];
  }
}

function buildNowSections(
  orders: Booking[],
  collapsed: Record<string, boolean>,
  leadMinutes: number,
  t: (k: string) => string,
): GroupSection[] {
  const now = new Date();
  const visibleOrders = orders.filter((order) => isNowOrder(order, now, leadMinutes));

  return GROUPS.map((group) => {
    const sectionOrders = visibleOrders.filter((order) => order.status === group.status);
    const isCollapsed = collapsed[`now:${group.key}`] ?? false;

    return {
      ...group,
      title: t(`orders.groups.${group.key}`),
      totalCount: sectionOrders.length,
      data: isCollapsed ? [] : sectionOrders,
    };
  });
}

function buildAllSections(
  orders: Booking[],
  collapsed: Record<string, boolean>,
  t: (k: string) => string,
): GroupSection[] {
  return GROUPS.map((group) => {
    const sectionOrders = orders.filter((order) => order.status === group.status);
    const isCollapsed = collapsed[`all:${group.key}`] ?? false;

    return {
      ...group,
      title: t(`orders.groups.${group.key}`),
      totalCount: sectionOrders.length,
      data: isCollapsed ? [] : sectionOrders,
    };
  });
}

function buildScheduledSections(
  orders: Booking[],
  collapsed: Record<string, boolean>,
  leadMinutes: number,
  t: (k: string) => string,
): GroupSection[] {
  const now = new Date();
  const scheduledOrders = orders
    .filter((order) => isFutureScheduledOrder(order, now, leadMinutes))
    .sort((left, right) => `${left.date}T${left.time}`.localeCompare(`${right.date}T${right.time}`));

  // Scheduled is only for future pending orders; accepted orders move into Now.
  const scheduledGroups = GROUPS.filter((g) => g.status === 'request');

  return scheduledGroups.map((group) => {
    const sectionOrders = scheduledOrders.filter((order) => order.status === group.status);
    const isCollapsed = collapsed[`scheduled:${group.key}`] ?? false;

    return {
      ...group,
      title: t(`orders.groups.${group.key}`),
      totalCount: sectionOrders.length,
      data: isCollapsed ? [] : sectionOrders,
    };
  });
}

export function OrdersScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  const { data, isLoading, isRefetching, refetch } = useOrders(isFocused);
  const { data: customerData } = useCustomerProfiles();
  const { data: restaurant, refetch: refetchRestaurant } = useMyRestaurant();
  const updateStatus = useUpdateStatus();
  const updateRestaurant = useUpdateRestaurantSettings();
  const socketConnected = useRealtimeStore((s) => s.socketConnected);
  const activeTab = useSettingsStore((s) => s.orderQueueFilter ?? 'now');
  const setOrderQueueFilter = useSettingsStore((s) => s.set);
  const scheduledOrderLeadMinutes = getScheduledOrderLeadMinutes(
    restaurant?.bookingPageConfig?.scheduledOrderLeadMinutes,
  );
  useNewItemAlert(data, { isCollection: true, scheduledLeadMinutes: scheduledOrderLeadMinutes });
  const bottomContentInset = useBottomTabBarHeight() + spacing.xl;
  const insets = useSafeAreaInsets();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [storeSheetOpen, setStoreSheetOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Booking | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [asapTimerHours, setAsapTimerHours] = useState('1');
  const [asapTimerMinutes, setAsapTimerMinutes] = useState('0');
  const [asapTimerError, setAsapTimerError] = useState<string | null>(null);
  const refreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const orders = data ?? [];
  const nowOrders = useMemo(() => {
    const now = new Date();
    return orders.filter((order) => isNowOrder(order, now, scheduledOrderLeadMinutes));
  }, [orders, scheduledOrderLeadMinutes]);
  const scheduledOrders = useMemo(() => {
    const now = new Date();
    return orders.filter((order) => isFutureScheduledOrder(order, now, scheduledOrderLeadMinutes));
  }, [orders, scheduledOrderLeadMinutes]);
  const allSections = useMemo(
    () => buildAllSections(orders, collapsedSections, t),
    [collapsedSections, orders, t],
  );
  const nowSections = useMemo(
    () => buildNowSections(orders, collapsedSections, scheduledOrderLeadMinutes, t),
    [collapsedSections, orders, scheduledOrderLeadMinutes, t],
  );
  const scheduledSections = useMemo(
    () => buildScheduledSections(orders, collapsedSections, scheduledOrderLeadMinutes, t),
    [collapsedSections, orders, scheduledOrderLeadMinutes, t],
  );
  const rawSections = activeTab === 'all' ? allSections : activeTab === 'scheduled' ? scheduledSections : nowSections;
  const sections = rawSections.filter((section) => section.totalCount > 0);
  const nowCount = nowOrders.filter((order) => order.status !== 'canceled' && order.status !== 'no_show').length;
  const scheduledCount = scheduledOrders.length;
  const allCount = orders.filter((order) => order.status !== 'canceled' && order.status !== 'no_show').length;
  const acceptAsapOrders = restaurant?.acceptAsapOrders ?? false;
  const asapMode = restaurant?.asapAvailabilityMode ?? 'schedule';
  const asapManualUntil = restaurant?.asapManualUntil ?? null;
  const asapScheduleOpen = restaurant?.asapScheduleOpen === true;
  const automaticAsap = asapMode === 'schedule';
  const asapControlsDisabled = updateRestaurant.isPending || !restaurant?.documentId;
  const modalLoading = selectedOrder ? pendingAction?.startsWith(`${selectedOrder.documentId}:`) ?? false : false;

  useEffect(() => () => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
  }, []);

  useEffect(() => {
    if (isFocused) void refetchRestaurant();
  }, [isFocused, refetchRestaurant]);

  const handleRefresh = useCallback(() => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    setManualRefreshing(true);
    refreshTimeoutRef.current = setTimeout(() => setManualRefreshing(false), 25_000);
    void Promise.all([refetch(), refetchRestaurant()]).finally(() => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
        refreshTimeoutRef.current = null;
      }
      setManualRefreshing(false);
    });
  }, [refetch, refetchRestaurant]);

  function openOrder(order: Booking) {
    if (isOrderBooking(order) && order.status === 'request') {
      setSelectedOrder(order);
      return;
    }

    navigation.navigate('BookingDetail', { documentId: order.documentId });
  }

  function closeApprovalModal() {
    if (modalLoading) return;
    setSelectedOrder(null);
  }

  function handleApproveOrder(order: Booking, payload: OrderApprovalPayload) {
    const actionKey = `${order.documentId}:approved`;
    setPendingAction(actionKey);
    updateStatus.mutate(
      {
        documentId: order.documentId,
        status: 'approved',
        booking: order,
        estimatedReadyMinutes: payload.estimatedReadyMinutes,
        readyDate: payload.readyDate,
        readyTime: payload.readyTime,
      },
      {
        onSuccess: () => {
          setSelectedOrder(null);
        },
        onSettled: () => setPendingAction(null),
      },
    );
  }

  function handleDeclineOrder(order: Booking) {
    const actionKey = `${order.documentId}:canceled`;
    setPendingAction(actionKey);
    updateStatus.mutate(
      {
        documentId: order.documentId,
        status: 'canceled',
        booking: order,
      },
      {
        onSuccess: () => setSelectedOrder(null),
        onSettled: () => setPendingAction(null),
      },
    );
  }

  function toggleSection(sectionKey: string) {
    const key = `${activeTab}:${sectionKey}`;
    setCollapsedSections((current) => ({
      ...current,
      [key]: !current[key],
    }));
  }

  function selectOrderFilter(filter: OrdersTab) {
    setOrderQueueFilter('orderQueueFilter', filter);
  }

  function saveAsapSettings(data: {
    acceptAsapOrders: boolean;
    asapAvailabilityMode: 'schedule' | 'manual_on' | 'manual_off';
    asapManualUntil?: string | null;
  }) {
    if (!restaurant?.documentId || updateRestaurant.isPending) return;

    updateRestaurant.mutate({
      documentId: restaurant.documentId,
      ...data,
    });
  }

  function toggleAutomaticAsap(value: boolean) {
    saveAsapSettings({
      acceptAsapOrders: value ? asapScheduleOpen : acceptAsapOrders,
      asapAvailabilityMode: value ? 'schedule' : acceptAsapOrders ? 'manual_on' : 'manual_off',
      asapManualUntil: null,
    });
  }

  function toggleAsapOrders(value: boolean) {
    if (automaticAsap) return;
    saveAsapSettings({
      acceptAsapOrders: value,
      asapAvailabilityMode: value ? 'manual_on' : 'manual_off',
      asapManualUntil: null,
    });
  }

  function startTimedAsap() {
    if (automaticAsap) return;
    const hours = Math.max(0, Number(asapTimerHours) || 0);
    const minutes = Math.max(0, Number(asapTimerMinutes) || 0);
    const totalMinutes = Math.round(hours * 60 + minutes);
    if (totalMinutes <= 0) {
      setAsapTimerError(t('orders.store.timerError'));
      return;
    }
    setAsapTimerError(null);
    saveAsapSettings({
      acceptAsapOrders: true,
      asapAvailabilityMode: 'manual_on',
      asapManualUntil: new Date(Date.now() + totalMinutes * 60_000).toISOString(),
    });
  }

  function formatManualUntil(value: string | null) {
    if (!value) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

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
      <SectionList<Booking, GroupSection>
        sections={sections}
        keyExtractor={(order) => order.documentId}
        renderItem={({ item }) => {
          const scheduledOnly = activeTab === 'scheduled';
          const actions = getCardActions(item, scheduledOnly, t);
          const primaryAction = actions[0];
          const secondaryAction = actions[1];
          const noShowCount = getProfileNoShowCount(customerData?.profileMap.get(guestKey(item)), item.documentId);
          const requestAcceptAction =
            item.status === 'request'
              ? {
                  label: t('actions.accept'),
                  variant: 'success' as const,
                  loading: pendingAction === `${item.documentId}:approved`,
                  onPress: () => setSelectedOrder(item),
                }
              : undefined;
          const requestDeclineAction =
            item.status === 'request'
              ? {
                  label: t('actions.decline'),
                  variant: 'danger' as const,
                  loading: pendingAction === `${item.documentId}:canceled`,
                  onPress: () => handleDeclineOrder(item),
                }
              : undefined;

          return (
            <BookingCard
              booking={item}
              hideStatusTags
              compactOrder
              onPress={() => openOrder(item)}
              onDetailsPress={
                item.status === 'request'
                  ? undefined
                  : () => navigation.navigate('BookingDetail', { documentId: item.documentId })
              }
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
                requestAcceptAction ??
                (item.status !== 'request' && primaryAction
                  ? {
                      label: primaryAction.label,
                      variant: actionVariant(primaryAction.targetStatus),
                      loading: pendingAction === `${item.documentId}:${primaryAction.targetStatus}`,
                      onPress: () => {
                        setPendingAction(`${item.documentId}:${primaryAction.targetStatus}`);
                        updateStatus.mutate(
                          {
                            documentId: item.documentId,
                            status: primaryAction.targetStatus,
                            booking: item,
                          },
                          { onSettled: () => setPendingAction(null) },
                        );
                      },
                    }
                  : undefined)
              }
              secondaryAction={
                requestDeclineAction ??
                (item.status !== 'request' && secondaryAction
                  ? {
                      label: secondaryAction.label,
                      variant: actionVariant(secondaryAction.targetStatus),
                      loading: pendingAction === `${item.documentId}:${secondaryAction.targetStatus}`,
                      onPress: () => {
                        setPendingAction(`${item.documentId}:${secondaryAction.targetStatus}`);
                        updateStatus.mutate(
                          { documentId: item.documentId, status: secondaryAction.targetStatus, booking: item },
                          { onSettled: () => setPendingAction(null) },
                        );
                      },
                    }
                  : undefined)
              }
            />
          );
        }}
        renderSectionFooter={({ section }) => {
          const isCollapsed = collapsedSections[`${activeTab}:${section.key}`] ?? false;
          if (isCollapsed || section.totalCount > 0) return null;

          return (
            <View
              style={{
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.md,
                marginBottom: spacing.xs,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: colors.border.subtle,
                backgroundColor: colors.bg.surface,
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  color: colors.text.muted,
                  fontFamily: fonts.body,
                  fontSize: fontSize.sm,
                }}
              >
                {t('orders.emptyInSection', { section: section.title.toLowerCase() })}
              </Text>
            </View>
          );
        }}
        renderSectionHeader={({ section }) => {
          const isCollapsed = collapsedSections[`${activeTab}:${section.key}`] ?? false;

          return (
            <Pressable
              onPress={() => toggleSection(section.key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: spacing.lg,
                marginBottom: spacing.sm,
                paddingHorizontal: 2,
                paddingVertical: spacing.xs,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Circle color={section.fg} fill={section.fg} size={8} />
                <Text
                  style={{
                    color: colors.text.primary,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.md,
                  }}
                >
                  {section.title}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View
                  style={{
                    minWidth: 24,
                    height: 24,
                    borderRadius: 12,
                    paddingHorizontal: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: section.bg,
                  }}
                >
                  <Text
                    style={{
                      color: section.fg,
                      fontFamily: fonts.bodyBold,
                      fontSize: fontSize.xs,
                    }}
                  >
                    {section.totalCount}
                  </Text>
                </View>
                {isCollapsed ? <ChevronRight color={colors.text.muted} size={18} /> : <ChevronDown color={colors.text.muted} size={18} />}
              </View>
            </Pressable>
          );
        }}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: bottomContentInset,
          flexGrow: 1,
        }}
        ListHeaderComponent={
          <View style={{ marginBottom: spacing.sm }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                marginBottom: spacing.md,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, paddingRight: spacing.md }}>
                <Text
                  style={{
                    color: colors.text.primary,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.xl,
                  }}
                >
                  {t('orders.title')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 4 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 99,
                      backgroundColor: socketConnected ? colors.accent.green : colors.text.muted,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: colors.text.muted,
                      fontFamily: fonts.body,
                      fontSize: fontSize.xs,
                    }}
                  >
                    {socketConnected ? t('orders.live') : t('orders.polling')}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => setStoreSheetOpen(true)}
                style={({ pressed }) => ({
                  height: 38,
                  paddingHorizontal: spacing.md,
                  borderRadius: radius.lg,
                  backgroundColor: pressed ? colors.bg.overlay : colors.bg.surface,
                  borderWidth: 1,
                  borderColor: acceptAsapOrders ? colors.accent.greenDim : colors.border.subtle,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: spacing.sm,
                })}
              >
                <Store color={acceptAsapOrders ? colors.accent.green : colors.text.secondary} size={17} />
                <Text
                  style={{
                    color: acceptAsapOrders ? colors.accent.green : colors.text.secondary,
                    fontFamily: fonts.bodyBold,
                    fontSize: fontSize.xs,
                  }}
                >
                  ASAP
                </Text>
              </Pressable>
            </View>

            <View
              style={{
                flexDirection: 'row',
                gap: spacing.xs,
                marginBottom: spacing.sm,
                padding: 4,
                borderRadius: radius.lg,
                backgroundColor: colors.bg.surface,
                borderWidth: 1,
                borderColor: colors.border.subtle,
              }}
            >
              {(['now', 'scheduled', 'all'] as const).map((tab) => {
                const active = tab === activeTab;
                const count = tab === 'all' ? allCount : tab === 'now' ? nowCount : scheduledCount;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => selectOrderFilter(tab)}
                    style={({ pressed }) => ({
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 9,
                      borderRadius: radius.md,
                      backgroundColor: active ? colors.text.primary : pressed ? colors.bg.elevated : 'transparent',
                    })}
                  >
                    <Text
                      style={{
                        color: active ? colors.bg.surface : colors.text.secondary,
                        fontFamily: fonts.bodyBold,
                        fontSize: fontSize.sm,
                      }}
                    >
                      {t(`orders.tabs.${tab}`)}
                    </Text>
                    <Text
                      style={{
                        color: active ? colors.bg.surface : colors.text.muted,
                        fontFamily: fonts.bodyBold,
                        fontSize: fontSize.xs,
                        marginLeft: 6,
                      }}
                    >
                      {count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: 'center', paddingBottom: spacing['2xl'] }}>
            <EmptyState
              icon={<ShoppingBag color={colors.text.muted} size={36} />}
              title={
                activeTab === 'scheduled'
                  ? t('orders.empty.scheduledTitle')
                  : activeTab === 'all'
                    ? t('orders.empty.allTitle')
                    : t('orders.empty.nowTitle')
              }
              description={
                activeTab === 'scheduled'
                  ? t('orders.empty.scheduledDesc')
                  : activeTab === 'all'
                    ? t('orders.empty.allDesc')
                  : t('orders.empty.nowDesc')
              }
            />
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing || isRefetching}
            onRefresh={handleRefresh}
            tintColor={colors.accent.amber}
          />
        }
        stickySectionHeadersEnabled={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        updateCellsBatchingPeriod={80}
        removeClippedSubviews
        scrollIndicatorInsets={{ bottom: bottomContentInset }}
      />

      <OrderApprovalModal
        visible={!!selectedOrder}
        booking={selectedOrder}
        loading={modalLoading}
        onClose={closeApprovalModal}
        onAccept={(payload) => {
          if (!selectedOrder) return;
          handleApproveOrder(selectedOrder, payload);
        }}
        onDecline={() => {
          if (!selectedOrder) return;
          handleDeclineOrder(selectedOrder);
        }}
      />

      <Modal
        transparent
        animationType="slide"
        visible={storeSheetOpen}
        onRequestClose={() => setStoreSheetOpen(false)}
      >
        <Pressable
          onPress={() => setStoreSheetOpen(false)}
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.28)',
            justifyContent: 'flex-end',
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: colors.bg.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.lg,
              paddingBottom: spacing.xl + insets.bottom,
              borderTopWidth: 1,
              borderColor: colors.border.subtle,
            }}
          >
            <View
              style={{
                alignSelf: 'center',
                width: 42,
                height: 4,
                borderRadius: 99,
                backgroundColor: colors.border.default,
                marginBottom: spacing.lg,
              }}
            />

            <Text
              style={{
                color: colors.text.primary,
                fontFamily: fonts.bodyBold,
                fontSize: fontSize.lg,
                marginBottom: spacing.xs,
              }}
            >
              {t('orders.store.title')}
            </Text>
            <Text
              style={{
                color: colors.text.secondary,
                fontFamily: fonts.body,
                fontSize: fontSize.base,
                marginBottom: spacing.xs,
              }}
            >
              {acceptAsapOrders ? t('orders.store.currentlyAccepting') : t('orders.store.currentlyNotAccepting')}
            </Text>
            <Text
              style={{
                color: colors.text.muted,
                fontFamily: fonts.body,
                fontSize: fontSize.sm,
                marginBottom: spacing.lg,
              }}
            >
              {t('orders.store.leadTime', { minutes: scheduledOrderLeadMinutes })}
            </Text>

            <View
              style={{
                borderRadius: radius.lg,
                backgroundColor: colors.bg.elevated,
                borderWidth: 1,
                borderColor: acceptAsapOrders ? colors.accent.greenDim : colors.border.subtle,
                padding: spacing.md,
                marginBottom: spacing.md,
              }}
            >
              <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.md }}>
                {acceptAsapOrders ? t('orders.store.statusOn') : t('orders.store.statusOff')}
              </Text>
              <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.sm, marginTop: 4 }}>
                {asapMode === 'schedule'
                  ? t(asapScheduleOpen ? 'orders.store.autoOpen' : 'orders.store.autoClosed')
                  : asapMode === 'manual_on' && asapManualUntil
                    ? t('orders.store.timerActive', { time: formatManualUntil(asapManualUntil) ?? '--:--' })
                    : asapMode === 'manual_on'
                      ? t('orders.store.manualOn')
                      : t('orders.store.manualOff')}
              </Text>
            </View>

            <View
              style={{
                borderRadius: radius.lg,
                backgroundColor: colors.bg.elevated,
                borderWidth: 1,
                borderColor: colors.border.subtle,
                padding: spacing.md,
                gap: spacing.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.md }}>
                    {t('orders.store.autoLabel')}
                  </Text>
                  <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.sm, marginTop: 2 }}>
                    {t('orders.store.autoHint')}
                  </Text>
                </View>
                <Switch
                  value={automaticAsap}
                  disabled={asapControlsDisabled}
                  onChange={toggleAutomaticAsap}
                />
              </View>

              <View style={{ height: 1, backgroundColor: colors.border.subtle }} />

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.md }}>
                    {t('orders.store.toggleLabel')}
                  </Text>
                  <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.sm, marginTop: 2 }}>
                    {t(automaticAsap ? 'orders.store.autoHint' : 'orders.store.toggleHint')}
                  </Text>
                </View>
                <Switch
                  value={acceptAsapOrders}
                  disabled={asapControlsDisabled || automaticAsap}
                  onChange={toggleAsapOrders}
                />
              </View>

              <View style={{ height: 1, backgroundColor: colors.border.subtle }} />

              <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.md }}>
                {t('orders.store.timerLabel')}
              </Text>
              <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.sm }}>
                {t('orders.store.timerHint')}
              </Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs, marginBottom: 6 }}>
                    {t('orders.store.hours')}
                  </Text>
                  <TextInput
                    value={asapTimerHours}
                    onChangeText={setAsapTimerHours}
                    keyboardType="number-pad"
                    editable={!automaticAsap}
                    style={{
                      opacity: automaticAsap ? 0.5 : 1,
                      height: 42,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.border.default,
                      backgroundColor: colors.bg.surface,
                      color: colors.text.primary,
                      paddingHorizontal: spacing.md,
                      fontFamily: fonts.bodyBold,
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs, marginBottom: 6 }}>
                    {t('orders.store.minutes')}
                  </Text>
                  <TextInput
                    value={asapTimerMinutes}
                    onChangeText={setAsapTimerMinutes}
                    keyboardType="number-pad"
                    editable={!automaticAsap}
                    style={{
                      opacity: automaticAsap ? 0.5 : 1,
                      height: 42,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.border.default,
                      backgroundColor: colors.bg.surface,
                      color: colors.text.primary,
                      paddingHorizontal: spacing.md,
                      fontFamily: fonts.bodyBold,
                    }}
                  />
                </View>
              </View>
              {asapTimerError ? (
                <Text style={{ color: colors.accent.red, fontFamily: fonts.body, fontSize: fontSize.sm }}>
                  {asapTimerError}
                </Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Pressable
                  disabled={asapControlsDisabled || automaticAsap}
                  onPress={startTimedAsap}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 42,
                    borderRadius: radius.md,
                    opacity: automaticAsap ? 0.5 : 1,
                    backgroundColor: pressed ? colors.accent.amberDim : colors.accent.amber,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: spacing.md,
                  })}
                >
                  <Text style={{ color: colors.bg.base, fontFamily: fonts.bodyBold, fontSize: fontSize.sm }}>
                    {t('orders.store.startTimer')}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={asapControlsDisabled || automaticAsap}
                  onPress={() => saveAsapSettings({ acceptAsapOrders: true, asapAvailabilityMode: 'manual_on', asapManualUntil: null })}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 42,
                    borderRadius: radius.md,
                    opacity: automaticAsap ? 0.5 : 1,
                    borderWidth: 1,
                    borderColor: colors.border.default,
                    backgroundColor: pressed ? colors.bg.overlay : colors.bg.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: spacing.md,
                  })}
                >
                  <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.sm, textAlign: 'center' }}>
                    {t('orders.store.untilOff')}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                disabled={asapControlsDisabled || automaticAsap}
                onPress={() => saveAsapSettings({ acceptAsapOrders: false, asapAvailabilityMode: 'manual_off', asapManualUntil: null })}
                style={({ pressed }) => ({
                  minHeight: 42,
                  borderRadius: radius.md,
                  opacity: automaticAsap ? 0.5 : 1,
                  borderWidth: 1,
                  borderColor: colors.accent.redDim,
                  backgroundColor: pressed ? colors.accent.redDim : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: spacing.md,
                })}
              >
                <Text style={{ color: colors.accent.red, fontFamily: fonts.bodyBold, fontSize: fontSize.sm }}>
                  {t('orders.store.turnOff')}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
