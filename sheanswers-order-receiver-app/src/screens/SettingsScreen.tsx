import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { Server, Printer } from 'lucide-react-native';
import { Screen } from '../components/ui/Screen';
import { Card } from '../components/ui/Card';
import { Switch } from '../components/ui/Switch';
import { Button } from '../components/ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useSettingsStore, type PollInterval } from '../lib/store/settingsStore';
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

export function SettingsScreen() {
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
      Alert.alert('Printer test sent', 'If this device has the Sunmi native module, a sample receipt should print now.');
      await loadPrinterInfo();
    } catch (error) {
      logCrashBreadcrumb('printer', 'manual_test_failed', {
        message: error instanceof Error ? error.message : String(error),
      });
      const message = error instanceof Error ? error.message : 'Unknown printer error';
      Alert.alert('Printer test failed', message);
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
      'Clear diagnostics',
      'Remove saved crash and unexpected-exit logs from this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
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
      'Reset profiling',
      'Clear saved performance counters and start a fresh profiling session on this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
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
          Settings
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: bottomContentInset, gap: spacing.md }}
        scrollIndicatorInsets={{ bottom: bottomContentInset }}
      >
        <Card>
          <SectionTitle>Restaurant</SectionTitle>
          <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.base }}>
            {restaurantName ?? '—'}
          </Text>
        </Card>

        <Card>
          <SectionTitle>Auto-print</SectionTitle>
          <ToggleRow
            label="Print bookings"
            description="Auto-print short thermal slips for new reservations"
            value={settings.autoPrintBookings}
            onChange={(v) => settings.set('autoPrintBookings', v)}
          />
          <ToggleRow
            label="Print orders"
            description="Print one compact prep slip when an order is accepted"
            value={settings.autoPrintOrders}
            onChange={(v) => settings.set('autoPrintOrders', v)}
          />
        </Card>

        <Card>
          <SectionTitle>Alerts</SectionTitle>
          <ToggleRow
            label="Sound"
            description="Play system sound on new items"
            value={settings.soundOn}
            onChange={(v) => settings.set('soundOn', v)}
          />
          <ToggleRow
            label="Vibration"
            description="Vibrate on new items"
            value={settings.vibrateOn}
            onChange={(v) => settings.set('vibrateOn', v)}
          />
        </Card>

        <Card>
          <SectionTitle>Poll interval</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            Backup polling cadence — push notifications still arrive instantly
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
          <SectionTitle>Appearance</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
            }}
          >
            Choose how the receiver app should look on this device.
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
                      textTransform: 'capitalize',
                    }}
                  >
                    {mode}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <SectionTitle>Performance profiling</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
              lineHeight: 16,
            }}
          >
            Tracks request timings, websocket traffic, and query invalidation churn for this app session.
          </Text>

          {loadingPerformanceProfile ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              Loading profiling data...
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
                <PrinterDetailRow label="Started" value={formatTimestamp(profile.startedAt)} />
                <PrinterDetailRow label="Updated" value={formatTimestamp(profile.lastUpdatedAt)} />
                <PrinterDetailRow
                  label="Fetches"
                  value={`${profile.fetches.totalCount} total / ${profile.fetches.totalErrors} errors`}
                />
                <PrinterDetailRow
                  label="Realtime"
                  value={`${profile.realtime.messageCount} msgs / ${profile.realtime.errorCount} errors`}
                />
                <PrinterDetailRow
                  label="Invalidations"
                  value={`${profile.invalidations.executedCount} executed / ${profile.invalidations.coalescedCount} coalesced`}
                />
              </View>

              <ProfileSection
                title="Top endpoints"
                emptyText="No requests recorded yet."
                items={profile.fetches.endpoints.slice(0, 5)}
                renderItem={(endpoint) => <EndpointProfileCard key={endpoint.key} endpoint={endpoint} />}
              />

              <ProfileSection
                title="Realtime"
                emptyText="No websocket traffic recorded yet."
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
                  Query invalidations
                </Text>
                <PrinterDetailRow label="All" value={`${profile.invalidations.byTarget.all}`} />
                <PrinterDetailRow label="Orders" value={`${profile.invalidations.byTarget.orders}`} />
                <PrinterDetailRow label="Reservations" value={`${profile.invalidations.byTarget.reservations}`} />
                <PrinterDetailRow label="Scheduled" value={`${profile.invalidations.scheduledCount}`} />
                <PrinterDetailRow label="Coalesced" value={`${profile.invalidations.coalescedCount}`} />
              </View>

              <ProfileSection
                title="Recent events"
                emptyText="No slow or notable events yet."
                items={profile.recentEvents.slice(0, 5)}
                renderItem={(event) => <PerformanceEventCard key={event.id} event={event} />}
              />
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" fullWidth onPress={() => void loadPerformanceProfile()}>
                Refresh profile
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="danger"
                fullWidth
                loading={clearingPerformanceProfile}
                onPress={handleClearPerformanceProfile}
              >
                Reset profile
              </Button>
            </View>
          </View>
        </Card>

        <Card>
          <SectionTitle>Diagnostics</SectionTitle>
          <Text
            style={{
              color: colors.text.muted,
              fontFamily: fonts.body,
              fontSize: fontSize.xs,
              marginBottom: spacing.sm,
              lineHeight: 16,
            }}
          >
            Saves recent JS crashes and flags the previous session if it ended unexpectedly while the app was active.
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
              <PrinterDetailRow label="Session" value={currentSession.sessionId} />
              <PrinterDetailRow label="Started" value={formatTimestamp(currentSession.startedAt)} />
              <PrinterDetailRow label="Route" value={currentSession.lastRoute ?? 'Unknown'} />
              <PrinterDetailRow label="App state" value={currentSession.lastAppState} />
            </View>
          ) : null}

          {loadingCrashDiagnostics ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              Loading diagnostics...
            </Text>
          ) : crashRecords.length === 0 ? (
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              No crash or unexpected-exit records saved on this device yet.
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
                Refresh diagnostics
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="danger"
                fullWidth
                loading={clearingCrashDiagnostics}
                onPress={handleClearCrashLogs}
              >
                Clear logs
              </Button>
            </View>
          </View>
        </Card>

        <Card>
          <SectionTitle>Server</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm }}>
            <Server color={colors.text.muted} size={16} />
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              Global backend URL from app env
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
            Set `EXPO_PUBLIC_API_URL` in the app env to change it globally.
          </Text>
        </Card>

        <Card>
          <SectionTitle>Sunmi printer</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm }}>
            <Printer color={colors.text.muted} size={16} />
            <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
              {loadingPrinterInfo
                ? 'Checking printer status...'
                : printerInfo?.nativeModuleLoaded
                  ? printerInfo?.hasPrinter === false
                    ? 'Native module loaded, but no Sunmi printer service responded'
                    : 'Native Sunmi printer module detected'
                  : 'No native Sunmi module loaded in this build'}
            </Text>
          </View>

          {!loadingPrinterInfo && printerInfo ? (
            <View style={{ gap: 6 }}>
              <PrinterDetailRow label="Adapter" value={printerInfo.adapter} />
              <PrinterDetailRow label="Module" value={printerInfo.nativeModuleLoaded ? 'Loaded' : 'Missing'} />
              <PrinterDetailRow label="Printer" value={printerInfo.hasPrinter == null ? 'Unknown' : printerInfo.hasPrinter ? 'Available' : 'Unavailable'} />
              <PrinterDetailRow label="Model" value={printerInfo.model ?? 'Unknown'} />
              <PrinterDetailRow label="Version" value={printerInfo.version ?? 'Unknown'} />
              <PrinterDetailRow label="Serial" value={printerInfo.serialNo ?? 'Unknown'} />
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
                Refresh status
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button fullWidth loading={testingPrinter} onPress={() => void handleTestPrinter()}>
                Test Sunmi printer
              </Button>
            </View>
          </View>
        </Card>

        <Button variant="danger" fullWidth onPress={logout}>
          Sign out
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
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.xs }}>
        {endpoint.method} {endpoint.path}
      </Text>
      <PrinterDetailRow label="Calls" value={`${endpoint.count}`} />
      <PrinterDetailRow label="Avg" value={formatDuration(endpoint.averageDurationMs)} />
      <PrinterDetailRow label="Max" value={formatDuration(endpoint.maxDurationMs)} />
      <PrinterDetailRow label="Errors" value={`${endpoint.errorCount}`} />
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
      <PrinterDetailRow label="Route" value={record.route ?? 'Unknown'} />
      <PrinterDetailRow label="State" value={record.appState} />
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
