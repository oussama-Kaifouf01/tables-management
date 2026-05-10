import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarClock, Mail, Phone, Users } from 'lucide-react-native';
import { Screen } from '../components/ui/Screen';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useCustomerProfiles } from '../lib/hooks/useCustomers';
import { getStatusVisuals } from '../lib/format/booking';
import { formatDate } from '../lib/format/date';
import type { RootStackParamList, TabParamList } from '../navigation/types';
import type { Booking } from '../types/booking';

interface Props {
  route: RouteProp<TabParamList, 'Customers'>;
  navigation: any;
}

export function CustomersScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { data, isLoading } = useCustomerProfiles();
  const bottomContentInset = useBottomTabBarHeight() + spacing.xl;
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(route.params?.guestKey ?? null);

  const profiles = data?.profiles ?? [];

  useEffect(() => {
    if (route.params?.guestKey) {
      setSelectedKey(route.params.guestKey);
      return;
    }

    if (!selectedKey && profiles.length > 0) {
      setSelectedKey(profiles[0].key);
    }
  }, [profiles, route.params?.guestKey, selectedKey]);

  const filteredProfiles = useMemo(() => {
    if (!search.trim()) return profiles;
    const q = search.toLowerCase();
    return profiles.filter((profile) =>
      profile.name.toLowerCase().includes(q) ||
      profile.phone.includes(q) ||
      profile.email.toLowerCase().includes(q),
    );
  }, [profiles, search]);

  const selectedProfile = filteredProfiles.find((profile) => profile.key === selectedKey)
    ?? profiles.find((profile) => profile.key === selectedKey)
    ?? filteredProfiles[0]
    ?? null;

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
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: bottomContentInset,
          gap: spacing.md,
        }}
      >
        <Card padding={spacing.lg}>
          <Text
            style={{
              color: colors.text.primary,
              fontFamily: fonts.display,
              fontSize: fontSize['2xl'],
              marginBottom: 4,
            }}
          >
            {t('customers.title')}
          </Text>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.sm,
              lineHeight: 20,
              marginBottom: spacing.md,
            }}
          >
            {t('customers.intro')}
          </Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('customers.searchPlaceholder')}
            placeholderTextColor={colors.text.muted}
            autoCorrect={false}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            importantForAutofill="no"
            underlineColorAndroid="transparent"
            style={{
              height: 44,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.border.default,
              backgroundColor: colors.bg.elevated,
              paddingHorizontal: spacing.md,
              color: colors.text.primary,
              fontFamily: fonts.body,
              fontSize: fontSize.sm,
            }}
          />
        </Card>

        {selectedProfile ? (
          <Card padding={spacing.lg}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text.primary, fontFamily: fonts.display, fontSize: fontSize.xl }}>
                  {selectedProfile.name || t('customers.unknown')}
                </Text>
                {selectedProfile.phone ? (
                  <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodyMedium, fontSize: fontSize.sm, marginTop: 6 }}>
                    {selectedProfile.phone}
                  </Text>
                ) : null}
                {selectedProfile.email ? (
                  <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs, marginTop: 4 }}>
                    {selectedProfile.email}
                  </Text>
                ) : null}
              </View>

              {selectedProfile.noShowCount > 0 ? (
                <Badge
                  label={t('common.noShowCount', { count: selectedProfile.noShowCount })}
                  bg={colors.accent.redDim}
                  fg={colors.accent.red}
                  size="md"
                />
              ) : (
                <Badge label={t('customers.cleanHistory')} bg={colors.accent.greenDim} fg={colors.accent.green} size="md" />
              )}
            </View>

            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
              <StatTile label={t('customers.stats.visits')} value={selectedProfile.visitCount} />
              <StatTile label={t('customers.stats.guests')} value={selectedProfile.totalPeople} />
              <StatTile label={t('customers.stats.avgParty')} value={Math.max(1, Math.round(selectedProfile.totalPeople / selectedProfile.visitCount))} />
            </View>
          </Card>
        ) : null}

        <Card padding={spacing.lg}>
          <SectionTitle>{t('customers.list')}</SectionTitle>
          {filteredProfiles.length === 0 ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.sm }}>
              {t('customers.noResults')}
            </Text>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {filteredProfiles.map((profile) => {
                const isSelected = selectedProfile?.key === profile.key;
                return (
                  <Pressable
                    key={profile.key}
                    onPress={() => setSelectedKey(profile.key)}
                    style={{
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.accent.amber : colors.border.subtle,
                      backgroundColor: isSelected ? colors.accent.amberDim : colors.bg.elevated,
                      padding: spacing.md,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                          {profile.name || t('customers.unknown')}
                        </Text>
                        <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs, marginTop: 4 }}>
                          {profile.phone || profile.email || t('customers.noContact')}
                        </Text>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Badge label={t('common.visitsCount', { count: profile.visitCount })} bg={colors.bg.surface} fg={colors.text.secondary} />
                        {profile.noShowCount > 0 ? (
                          <Badge label={t('common.noShowCount', { count: profile.noShowCount })} bg={colors.accent.redDim} fg={colors.accent.red} />
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {selectedProfile ? (
          <Card padding={spacing.lg}>
            <SectionTitle>{t('customers.history')}</SectionTitle>
            <View style={{ gap: spacing.sm }}>
              {selectedProfile.bookings.map((booking) => (
                <HistoryRow
                  key={booking.documentId}
                  booking={booking}
                  onView={() =>
                    navigation.navigate('BookingDetail' as keyof RootStackParamList, {
                      documentId: booking.documentId,
                    })
                  }
                />
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>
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

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bg.elevated,
        borderRadius: radius.lg,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.sm,
      }}
    >
      <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyBold, fontSize: fontSize.xl, marginBottom: 2 }}>
        {value}
      </Text>
      <Text style={{ color: colors.text.muted, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
        {label}
      </Text>
    </View>
  );
}

function HistoryRow({ booking, onView }: { booking: Booking; onView: () => void }) {
  const { t } = useTranslation();
  const status = getStatusVisuals(booking.status, booking.source, booking.metadata, booking.fulfillmentMethod);
  const isRisky = booking.status === 'no_show';

  return (
    <View
      style={{
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: isRisky ? colors.accent.red : colors.border.subtle,
        backgroundColor: colors.bg.elevated,
        padding: spacing.md,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
              {t('customers.atTime', { date: formatDate(booking.date), time: booking.time })}
            </Text>
            <Badge label={status.label} bg={status.bg} fg={status.fg} />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap', marginTop: spacing.sm }}>
            <Meta icon={<Users color={colors.text.muted} size={14} />} text={t('common.guestCount', { count: booking.people })} />
            {booking.guest?.phone ? <Meta icon={<Phone color={colors.text.muted} size={14} />} text={booking.guest.phone} /> : null}
            {booking.guest?.email ? <Meta icon={<Mail color={colors.text.muted} size={14} />} text={booking.guest.email} /> : null}
          </View>
        </View>

        {isRisky ? <AlertTriangle color={colors.accent.red} size={18} /> : <CalendarClock color={colors.text.muted} size={18} />}
      </View>

      <View style={{ marginTop: spacing.md }}>
        <Button size="sm" variant="ghost" onPress={onView}>
          {t('customers.viewBooking')}
        </Button>
      </View>
    </View>
  );
}

function Meta({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {icon}
      <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
        {text}
      </Text>
    </View>
  );
}
