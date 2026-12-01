type ReceiverUpdateManifest = {
  channel: string;
  platform: 'android';
  configured: boolean;
  updateAvailable: boolean;
  nativeUpdateRequired: boolean;
  force: boolean;
  latest: {
    version: string | null;
    versionCode: number | null;
    runtimeVersion: string | null;
    apkUrl: string | null;
    releaseNotes: string | null;
  };
  current: {
    version: string | null;
    versionCode: number | null;
    runtimeVersion: string | null;
  };
};

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function cleanChannel(value: unknown): string {
  const channel = cleanString(value)?.toLowerCase();
  if (!channel) return 'preview';
  return channel.replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'preview';
}

function positiveInt(value: unknown): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function boolEnv(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function envFor(channel: string, name: string): string | null {
  const normalized = channel.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return cleanString(process.env[`RECEIVER_ANDROID_${normalized}_${name}`])
    ?? cleanString(process.env[`RECEIVER_ANDROID_${name}`]);
}

const PREVIEW_RECEIVER_RELEASE = {
  version: '1.0.5',
  versionCode: 7,
  runtimeVersion: '1.0.5',
  apkUrl: 'https://github.com/oussama-Kaifouf01/ordevo-receiver-releases/releases/download/v1.0.5/ordevo-receiver-1.0.5-build-7.apk',
  releaseNotes: 'Reliable native APK self-updates with Android installer permission and browser bootstrap fallback',
};

export default {
  async android(ctx) {
    const channel = cleanChannel(ctx.query?.channel);
    const currentVersion = cleanString(ctx.query?.version);
    const currentRuntimeVersion = cleanString(ctx.query?.runtimeVersion);
    const currentVersionCode = positiveInt(ctx.query?.versionCode);

    // Keep the currently released preview APK in the route so a stale
    // container environment cannot hide a native update from Sunmi devices.
    // Environment values can still publish any later version code.
    const envVersionCode = positiveInt(envFor(channel, 'VERSION_CODE'));
    const useBundledPreview = channel === 'preview' &&
      (envVersionCode === null || envVersionCode < PREVIEW_RECEIVER_RELEASE.versionCode);
    const latestVersion = useBundledPreview
      ? PREVIEW_RECEIVER_RELEASE.version
      : envFor(channel, 'VERSION');
    const latestRuntimeVersion = useBundledPreview
      ? PREVIEW_RECEIVER_RELEASE.runtimeVersion
      : envFor(channel, 'RUNTIME_VERSION');
    const latestVersionCode = useBundledPreview
      ? PREVIEW_RECEIVER_RELEASE.versionCode
      : envVersionCode;
    const apkUrl = useBundledPreview
      ? PREVIEW_RECEIVER_RELEASE.apkUrl
      : envFor(channel, 'APK_URL');
    const releaseNotes = useBundledPreview
      ? PREVIEW_RECEIVER_RELEASE.releaseNotes
      : envFor(channel, 'RELEASE_NOTES');
    const force = boolEnv(envFor(channel, 'FORCE'));

    const hasNewerVersionCode =
      latestVersionCode !== null &&
      currentVersionCode !== null &&
      latestVersionCode > currentVersionCode;
    // OTA manifests can expose the new project's versionCode even while the
    // device is still running the older native APK. Runtime versions come from
    // the installed native binary and remain the reliable compatibility
    // boundary, so a mismatch must always offer the APK upgrade.
    const hasDifferentRuntime =
      !!latestRuntimeVersion &&
      !!currentRuntimeVersion &&
      latestRuntimeVersion !== currentRuntimeVersion;
    const updateAvailable = !!apkUrl && (hasNewerVersionCode || hasDifferentRuntime);

    const manifest: ReceiverUpdateManifest = {
      channel,
      platform: 'android',
      configured: !!apkUrl,
      updateAvailable,
      nativeUpdateRequired: updateAvailable,
      force: updateAvailable && force,
      latest: {
        version: latestVersion,
        versionCode: latestVersionCode,
        runtimeVersion: latestRuntimeVersion,
        apkUrl,
        releaseNotes,
      },
      current: {
        version: currentVersion,
        versionCode: currentVersionCode,
        runtimeVersion: currentRuntimeVersion,
      },
    };

    ctx.set('Cache-Control', 'no-store');
    ctx.body = { data: manifest };
  },
};
