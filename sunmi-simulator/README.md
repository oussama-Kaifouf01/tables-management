# SUNMI V2s browser simulator

This Coolify Compose application runs the existing order receiver APK in a persistent Android 11 emulator and exposes one authenticated browser URL. It does not rebuild or alter the POS APK.

## Components

- `android` runs `budtmo/docker-android` with a Samsung phone profile, software CPU/GPU rendering, a 720 × 1440 display, and persistent emulator data. This mode runs on hosts without `/dev/kvm` and may boot or respond more slowly.
- `portal` serves the browser UI, proxies noVNC over the same HTTPS origin, and uses private ADB networking to install or relaunch the POS app.
- `printer/` builds a small Android service against SUNMI printer library 1.0.24. Its package, AIDL action, and method signatures match the AIDL client shipped in the POS APK. It captures text, alignment, font styles, bitmap, QR, barcode, columns, and raw print operations. The portal reads the service's private event file through internal ADB and renders 58 mm receipts.

The Android emulator and receipt history use persistent Docker volumes. The emulator's VNC and ADB ports are only available inside the Compose network; there are no host port mappings.

## Coolify settings

Create a Git based Docker Compose application from this repository and branch `codex/sunmi-simulator`:

- Base directory: `/sunmi-simulator`
- Compose file: `docker-compose.yml`
- Domain: `https://sunmi.sheanswers.com`, routed to Compose service `portal`, port `3000`

Set these Coolify environment variables before deploying:

| Variable | Purpose |
| --- | --- |
| `AUTH_USERNAME` | Browser login name (defaults to `akram`) |
| `AUTH_PASSWORD` | Browser login password; keep it masked in Coolify |
| `RECEIVER_APK_URL` | Private, time-limited download URL for the existing EAS APK; keep it masked and literal |

The portal downloads the APK once, checks it against the recorded SHA-256, installs the AIDL service and then installs the existing APK with `adb install -r`. `adb install -r` preserves the app's data on restarts.

The Android profile is Android 11 (API 30), compatible with the APK's minimum SDK 24. Authentication is enforced by the portal so it also protects the VNC iframe and websocket. The Coolify proxy handles TLS.

## Local checks

`printer/build-apk.sh` creates and signs the mock service APK during the portal image build. `npm run build` bundles the browser client. Do not put the downloaded POS APK or an EAS artifact URL in this repository.
