import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { Server, Printer } from 'lucide-react-native';
import { changeLanguage, SUPPORTED_LANGUAGES, type SupportedLanguage } from '../lib/i18n';
import { Screen } from '../components/ui/Screen';
import { Card } from '../components/ui/Card';
import { Switch } from '../components/ui/Switch';
import { Button } from '../components/ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useSettingsStore, type MainOpeningTab, type PollInterval } from '../lib/store/settingsStore';
import { useAuthStore } from '../lib/store/authStore';
import { useLogout } from '../lib/hooks/useAuth';
import { getApiUrl } from '../lib/api/client';
import {
  clearCrashDiagnostics,
  getCrashDiagnostics,
  logCrashBreadcrumb,
  type CrashDiagnosticsSnapshot,
  type CrashRecord,
} from '../lib/diagnostics/crashReporter';
import {
  clearPerformanceProfile,
  getPerformanceProfile,
  type EndpointProfile,
  type PerformanceProfileSnapshot,
  type RecentPerformanceEvent,
} from '../lib/diagnostics/performanceProfiler';
import {
  describePrinterStatusAction,
  getCurrentPrinterStatus,
  getPrinterDiagnostics,
  testPrinterReceipt,
  type PrinterDiagnostics,
  type PrinterStatusSnapshot,
} from '../lib/printer';

const POLL_OPTIONS: PollInterval[] = [15, 30, 60];
const MAIN_OPENING_TABS: MainOpeningTab[] = ['Bookings', 'Orders', 'Customers', 'Settings'];

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const settings = useSettingsStore();
  const restaurantName = useAuthStore((s) => s.restaurantName);
  const logout = useLogout();
  const bottomContentInset = useBottomTabBarHeight() + spacing.md;
  const [printerInfo, setPrinterInfo] = useState<PrinterDiagnostics | null>(null);
  const [printerStatus, setPrinterStatus] = useState<PrinterStatusSnapshot | null>(null);
  const [crashDiagnostics, setCrashDiagnostics] = useState<CrashDiagnosticsSnapshot | null>(null);
  const [performanceProfile, setPerformanceProfile] = useState<PerformanceProfileSnapshot | null>(null);
  const [loadingPrinterInfo, setLoadingPrinterInfo] = useState(true);
  const [loadingCrashDiagnostics, setLoadingCrashDiagnostics] = useState(true);
  const [loadingPerformanceProfile, setLoadingPerformanceProfile] = useState(true);
  const [testingPrinter, setTestingPrinter] = useState(false);
  const [clearingCrashDiagnostics, setClearingCrashDiagnostics] = useState(false);
  const [clearingPerformanceProfile, setClearingPerformanceProfile] = useState(false);

  useEffect(() => {
    void loadPrinterInfo();
    void loadCrashDiagnostics();
    void loadPerformanceProfile();
  }, []);

  async function loadPrinterInfo() {
    setLoadingPrinterInfo(true);
    try {
      setPrinterInfo(await getPrinterDiagnostics());
      setPrinterStatus(await getCurrentPrinterStatus());
    } finally {
      setLoadingPrinterInfo(false);
    }
  }

  async function handleTestPrinter() {
    setTestingPrinter(true);
    try {
      logCrashBreadcrumb('printer', 'manual_test_started');
      await testPrinterReceipt();
      logCrashBreadcrumb('printer', 'manual_test_succeeded');
      setPrinterStatus(describePrinterStatusAction(1));
      Alert.alert(t('settings.printer.testSuccessTitle'), t('settings.printer.testSuccessMessage'));
      await loadPrinterInfo();
    } catch (error) {
      logCrashBreadcrumb('printer', 'manual_test_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
      const message = error instanceof Error ? error.message : t('settings.printer.testFailedMessage');
      Alert.alert(t('settings.printer.testFailedTitle'), message);
    } finally {
      setTestingPrinter(false);
    }
  }

  async function loadCrashDiagnostics() {
    setLoadingCrashDiagnostics(true);
    try {
      setCrashDiagnostics(await getCrashDiagnostics());
    } finally {
      setLoadingCrashDiagnostics(false);
    }
  }

  async function loadPerformanceProfile() {
    setLoadingPerformanceProfile(true);
    try {
      setPerformanceProfile(await getPerformanceProfile());
    } finally {
      setLoadingPerformanceProfile(false);
    }
  }

  function handleClearCrashLogs() {
    Alert.alert(
      t('settings.diagnostics.clearTitle'),
      t('settings.diagnostics.clearMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.clear'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setClearingCrashDiagnostics(true);
              try {
                await clearCrashDiagnostics();
                await loadCrashDiagnostics();
              } finally {
                setClearingCrashDiagnostics(false);
              }
            })();
          },
        },
      ],
    );
  }

  function handleClearPerformanceProfile() {
    Alert.alert(
      t('settings.performance.resetTitle'),
      t('settings.performance.resetMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.reset'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setClearingPerformanceProfile(true);
              try {
                await clearPerformanceProfile();
                await loadPerformanceProfile();
              } finally {
                setClearingPerformanceProfile(false);
              }
            })();
          },
        },
      ],
    );
  }

  const crashRecords = crashDiagnostics?.records ?? [];
  const currentSession = crashDiagnostics?.currentSession ?? null;
  const profile = performanceProfile;

  return (
    <Screen edges={['top']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
        <Text style={{ color: colors.text.primary, fontFamily: fonts.display, fontSize: fontSize['2xl'] }}>
          {t('settings.title')}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: bottomContentInset, gap: spacing.md }}
        scrollIndicatorInsets={{ bottom: bottomContentInset }}
      >
        <Card>
          <SectionTitle>{t('settings.restaurant')}</SectionTitle>
          <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.base }}>
            {restaurantName ?? '—'}
          </Text>
        </Card>

        <Card>
          <SectionTitle>{t('settings.language.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            {t('settings.language.hint')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SUPPORTED_LANGUAGES.map((lng) => {
              const active = i18n.language === lng;
              return (
                <Pressable
                  key={lng}
                  onPress={() => {
                    settings.set('language', lng);
                    void changeLanguage(lng);
                  }}
                  style={{
                    flexGrow: 1,
                    flexBasis: '45%',
                    paddingVertical: 10,
                    borderRadius: radius.md,
                    backgroundColor: active ? colors.accent.amberDim : colors.bg.elevated,
                    borderWidth: 1,
                    borderColor: active ? colors.accent.amber : colors.border.default,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.accent.amber : colors.text.secondary,
                      fontFamily: fonts.bodySemiBold,
                      fontSize: fontSize.sm,
                    }}
                  >
                    {t(`settings.language.${lng}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.openingTab.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            {t('settings.openingTab.hint')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MAIN_OPENING_TABS.map((tab) => {
              const active = settings.mainOpeningTab === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => settings.set('mainOpeningTab', tab)}
                  style={{
                    flexGrow: 1,
                    flexBasis: '45%',
                    paddingVertical: 10,
                    borderRadius: radius.md,
                    backgroundColor: active ? colors.accent.amberDim : colors.bg.elevated,
                    borderWidth: 1,
                    borderColor: active ? colors.accent.amber : colors.border.default,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.accent.amber : colors.text.secondary,
                      fontFamily: fonts.bodySemiBold,
                      fontSize: fontSize.sm,
                    }}
                  >
                    {t(`tabs.${tab.toLowerCase()}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.autoPrint.title')}</SectionTitle>
          <ToggleRow
            label={t('settings.autoPrint.bookingsLabel')}
            description={t('settings.autoPrint.bookingsDesc')}
            value={settings.autoPrintBookings}
            onChange={(v) => settings.set('autoPrintBookings', v)}
          />
          <ToggleRow
            label={t('settings.autoPrint.ordersLabel')}
            description={t('settings.autoPrint.ordersDesc')}
            value={settings.autoPrintOrders}
            onChange={(v) => settings.set('autoPrintOrders', v)}
          />
          <ToggleRow
            label={t('settings.autoPrint.estimatedTimeLabel')}
            description={t('settings.autoPrint.estimatedTimeDesc')}
            value={settings.printEstimatedReadyTime}
            onChange={(v) => settings.set('printEstimatedReadyTime', v)}
          />
        </Card>

        <Card>
          <SectionTitle>{t('settings.alerts.title')}</SectionTitle>
          <ToggleRow
            label={t('settings.alerts.soundLabel')}
            description={t('settings.alerts.soundDesc')}
            value={settings.soundOn}
            onChange={(v) => settings.set('soundOn', v)}
          />
          <ToggleRow
            label={t('settings.alerts.vibrationLabel')}
            description={t('settings.alerts.vibrationDesc')}
            value={settings.vibrateOn}
            onChange={(v) => settings.set('vibrateOn', v)}
          />
        </Card>

        <Card>
          <SectionTitle>{t('settings.poll.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            {t('settings.poll.hint')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {POLL_OPTIONS.map((opt) => {
              const active = settings.pollIntervalSec === opt;
              return (
                <Pressable
                  key={opt}
                  onPress={() => settings.set('pollIntervalSec', opt)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: radius.md,
                    backgroundColor: active ? colors.accent.amberDim : colors.bg.elevated,
                    borderWidth: 1,
                    borderColor: active ? colors.accent.amber : colors.border.default,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.accent.amber : colors.text.secondary,
                      fontFamily: fonts.bodySemiBold,
                      fontSize: fontSize.sm,
                    }}
                  >
                    {opt}s
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.appearance.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            {t('settings.appearance.hint')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['dark', 'light'] as const).map((mode) => {
              const active = settings.themeMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => settings.set('themeMode', mode)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: radius.md,
                    backgroundColor: active ? colors.accent.amberDim : colors.bg.elevated,
                    borderWidth: 1,
                    borderColor: active ? colors.accent.amber : colors.border.default,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.accent.amber : colors.text.secondary,
                      fontFamily: fonts.bodySemiBold,
                      fontSize: fontSize.sm,
                    }}
                  >
                    {t(`settings.appearance.${mode}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.performance.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
              lineHeight: 16,
            }}
          >
            {t('settings.performance.hint')}
          </Text>

          {loadingPerformanceProfile ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {t('settings.performance.loading')}
            </Text>
          ) : profile ? (
            <View style={{ gap: spacing.md }}>
              <View
                style={{
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: colors.border.subtle,
                  backgroundColor: colors.bg.elevated,
                  padding: spacing.md,
                  gap: 6,
                }}
              >
                <PrinterDetailRow label={t('settings.performance.started')} value={formatTimestamp(profile.startedAt)} />
                <PrinterDetailRow label={t('settings.performance.updated')} value={formatTimestamp(profile.lastUpdatedAt)} />
                <PrinterDetailRow
                  label={t('settings.performance.fetches')}
                  value={t('settings.performance.fetchesValue', { total: profile.fetches.totalCount, errors: profile.fetches.totalErrors })}
                />
                <PrinterDetailRow
                  label={t('settings.performance.realtime')}
                  value={t('settings.performance.realtimeValue', { messages: profile.realtime.messageCount, errors: profile.realtime.errorCount })}
                />
                <PrinterDetailRow
                  label={t('settings.performance.invalidations')}
                  value={t('settings.performance.invalidationsValue', { executed: profile.invalidations.executedCount, coalesced: profile.invalidations.coalescedCount })}
                />
              </View>

              <ProfileSection
                title={t('settings.performance.topEndpoints')}
                emptyText={t('settings.performance.noRequests')}
                items={profile.fetches.endpoints.slice(0, 5)}
                renderItem={(endpoint) => <EndpointProfileCard key={endpoint.key} endpoint={endpoint} />}
              />

              <ProfileSection
                title={t('settings.performance.realtimeSection')}
                emptyText={t('settings.performance.noTraffic')}
                items={Object.entries(profile.realtime.byType)}
                renderItem={([type, count]) => (
                  <PrinterDetailRow key={type} label={type} value={`${count}`} />
                )}
              />

              <View
                style={{
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: colors.border.subtle,
                  backgroundColor: colors.bg.elevated,
                  padding: spacing.md,
                  gap: 6,
                }}
              >
                <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                  {t('settings.performance.queryInvalidations')}
                </Text>
                <PrinterDetailRow label={t('settings.performance.all')} value={`${profile.invalidations.byTarget.all}`} />
                <PrinterDetailRow label={t('settings.performance.ordersLabel')} value={`${profile.invalidations.byTarget.orders}`} />
                <PrinterDetailRow label={t('settings.performance.reservations')} value={`${profile.invalidations.byTarget.reservations}`} />
                <PrinterDetailRow label={t('settings.performance.scheduled')} value={`${profile.invalidations.scheduledCount}`} />
                <PrinterDetailRow label={t('settings.performance.coalesced')} value={`${profile.invalidations.coalescedCount}`} />
              </View>

              <ProfileSection
                title={t('settings.performance.recentEvents')}
                emptyText={t('settings.performance.noEvents')}
                items={profile.recentEvents.slice(0, 5)}
                renderItem={(event) => <PerformanceEventCard key={event.id} event={event} />}
              />
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" fullWidth onPress={() => void loadPerformanceProfile()}>
                {t('settings.performance.refresh')}
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="danger"
                fullWidth
                loading={clearingPerformanceProfile}
                onPress={handleClearPerformanceProfile}
              >
                {t('settings.performance.resetBtn')}
              </Button>
            </View>
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.diagnostics.title')}</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
              lineHeight: 16,
            }}
          >
            {t('settings.diagnostics.hint')}
          </Text>

          {currentSession ? (
            <View
              style={{
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.border.subtle,
                backgroundColor: colors.bg.elevated,
                padding: spacing.md,
                gap: 6,
                marginBottom: spacing.md,
              }}
            >
              <PrinterDetailRow label={t('settings.diagnostics.session')} value={currentSession.sessionId} />
              <PrinterDetailRow label={t('settings.diagnostics.started')} value={formatTimestamp(currentSession.startedAt)} />
              <PrinterDetailRow label={t('settings.diagnostics.route')} value={currentSession.lastRoute ?? t('common.unknown')} />
              <PrinterDetailRow label={t('settings.diagnostics.appState')} value={currentSession.lastAppState} />
            </View>
          ) : null}

          {loadingCrashDiagnostics ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {t('settings.diagnostics.loading')}
            </Text>
          ) : crashRecords.length === 0 ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {t('settings.diagnostics.noRecords')}
            </Text>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {crashRecords.slice(0, 3).map((record) => (
                <CrashLogCard key={record.id} record={record} />
              ))}
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" fullWidth onPress={() => void loadCrashDiagnostics()}>
                {t('settings.diagnostics.refresh')}
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="danger"
                fullWidth
                loading={clearingCrashDiagnostics}
                onPress={handleClearCrashLogs}
              >
                {t('settings.diagnostics.clearBtn')}
              </Button>
            </View>
          </View>
        </Card>

        <Card>
          <SectionTitle>{t('settings.server.title')}</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm }}>
            <Server color={colors.text.muted} size={16} />
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {t('settings.server.hint')}
            </Text>
          </View>
          <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
            {getApiUrl()}
          </Text>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginTop: spacing.xs,
              lineHeight: 16,
            }}
          >
            {t('settings.server.envHint')}
          </Text>
        </Card>

        <Card>
          <SectionTitle>{t('settings.printer.title')}</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm }}>
            <Printer color={colors.text.muted} size={16} />
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {loadingPrinterInfo
                ? t('settings.printer.checking')
                : printerInfo?.nativeModuleLoaded
                  ? printerInfo?.hasPrinter === false
                    ? t('settings.printer.loadedNoPrinter')
                    : t('settings.printer.loaded')
                  : t('settings.printer.notLoaded')}
            </Text>
          </View>

          {!loadingPrinterInfo && printerInfo ? (
            <View style={{ gap: 6 }}>
              <PrinterDetailRow label={t('settings.printer.adapter')} value={printerInfo.adapter} />
              <PrinterDetailRow label={t('settings.printer.module')} value={printerInfo.nativeModuleLoaded ? t('settings.printer.moduleLoaded') : t('settings.printer.moduleMissing')} />
              <PrinterDetailRow label={t('settings.printer.printer')} value={printerInfo.hasPrinter == null ? t('common.unknown') : printerInfo.hasPrinter ? t('settings.printer.printerAvailable') : t('settings.printer.printerUnavailable')} />
              <PrinterDetailRow label={t('settings.printer.model')} value={printerInfo.model ?? t('common.unknown')} />
              <PrinterDetailRow label={t('settings.printer.version')} value={printerInfo.version ?? t('common.unknown')} />
              <PrinterDetailRow label={t('settings.printer.serial')} value={printerInfo.serialNo ?? t('common.unknown')} />
            </View>
          ) : null}

          {printerStatus ? (
            <View
              style={{
                marginTop: spacing.md,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor:
                  printerStatus.severity === 'error'
                    ? colors.accent.red
                    : printerStatus.severity === 'warning'
                      ? colors.accent.amber
                      : printerStatus.severity === 'success'
                        ? colors.accent.green
                        : colors.border.default,
                backgroundColor:
                  printerStatus.severity === 'error'
                    ? colors.accent.redDim
                    : printerStatus.severity === 'warning'
                      ? colors.accent.amberDim
                      : printerStatus.severity === 'success'
                        ? colors.accent.greenDim
                        : colors.bg.elevated,
                padding: spacing.md,
              }}
            >
              <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
                {printerStatus.label}
              </Text>
              <Text
                style={{
                  color: colors.text.secondary,
                  fontFamily: fonts.body,
                  fontSize: fontSize.xs,
                  marginTop: 4,
                  lineHeight: 16,
                }}
              >
                {printerStatus.detail}
              </Text>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" fullWidth onPress={() => void loadPrinterInfo()}>
                {t('settings.printer.refresh')}
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button fullWidth loading={testingPrinter} onPress={() => void handleTestPrinter()}>
                {t('settings.printer.test')}
              </Button>
            </View>
          </View>
        </Card>

        <Button variant="danger" fullWidth onPress={logout}>
          {t('settings.signOut')}
        </Button>
      </ScrollView>
    </Screen>
  );
}

function PrinterDetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
        {label}
      </Text>
      <Text
        numberOfLines={1}
        style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.xs, flexShrink: 1 }}
      >
        {value}
      </Text>
    </View>
  );
}

function ProfileSection<T>({
  title,
  emptyText,
  items,
  renderItem,
}: {
  title: string;
  emptyText: string;
  items: T[];
  renderItem: (item: T) => React.ReactNode;
}) {
  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border.subtle,
        backgroundColor: colors.bg.elevated,
        padding: spacing.md,
        gap: 8,
      }}
    >
      <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm }}>
        {title}
      </Text>
      {items.length === 0 ? (
        <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
          {emptyText}
        </Text>
      ) : (
        items.map(renderItem)
      )}
    </View>
  );
}

function EndpointProfileCard({ endpoint }: { endpoint: EndpointProfile }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.xs }}>
        {endpoint.method} {endpoint.path}
      </Text>
      <PrinterDetailRow label={t('settings.performance.calls')} value={`${endpoint.count}`} />
      <PrinterDetailRow label={t('settings.performance.avg')} value={formatDuration(endpoint.averageDurationMs)} />
      <PrinterDetailRow label={t('settings.performance.max')} value={formatDuration(endpoint.maxDurationMs)} />
      <PrinterDetailRow label={t('settings.performance.errors')} value={`${endpoint.errorCount}`} />
    </View>
  );
}

function PerformanceEventCard({ event }: { event: RecentPerformanceEvent }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
        <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.xs, flex: 1 }}>
          {event.label}
        </Text>
        <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
          {formatTimestamp(event.timestamp)}
        </Text>
      </View>
      {event.detail ? (
        <Text style={{ color: colors.text.secondary, fontFamily: fonts.body, fontSize: fontSize.xs, lineHeight: 16 }}>
          {event.detail}
        </Text>
      ) : null}
      {typeof event.durationMs === 'number' ? (
        <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
          {formatDuration(event.durationMs)}
        </Text>
      ) : null}
    </View>
  );
}

function CrashLogCard({ record }: { record: CrashRecord }) {
  const { t } = useTranslation();
  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: record.fatal ? colors.accent.red : colors.border.subtle,
        backgroundColor: record.fatal ? colors.accent.redDim : colors.bg.elevated,
        padding: spacing.md,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
        <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.sm, flex: 1 }}>
          {record.kind.replace(/_/g, ' ')}
        </Text>
        <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
          {formatTimestamp(record.timestamp)}
        </Text>
      </View>
      <Text style={{ color: colors.text.primary, fontFamily: fonts.body, fontSize: fontSize.xs, lineHeight: 16 }}>
        {record.message}
      </Text>
      <PrinterDetailRow label={t('settings.diagnostics.route')} value={record.route ?? t('common.unknown')} />
      <PrinterDetailRow label={t('settings.diagnostics.state')} value={record.appState} />
      {record.stack ? (
        <Text
          numberOfLines={4}
          style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs, lineHeight: 16 }}
        >
          {record.stack}
        </Text>
      ) : null}
    </View>
  );
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) return 'Unknown';

  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function formatDuration(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unknown';
  return `${Math.round(value)} ms`;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        color: colors.text.muted,
        fontFamily: fonts.bodyMedium,
        fontSize: fontSize.xs,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        marginBottom: 10,
      }}
    >
      {children}
    </Text>
  );
}

function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
      }}
    >
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={{ color: colors.text.primary, fontFamily: fonts.bodyMedium, fontSize: fontSize.sm }}>
          {label}
        </Text>
        {description && (
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginTop: 2,
              lineHeight: 16,
            }}
          >
            {description}
          </Text>
        )}
      </View>
      <Switch value={value} onChange={onChange} />
    </View>
  );
}
