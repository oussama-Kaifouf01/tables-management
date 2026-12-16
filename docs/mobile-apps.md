# Mobile Apps

There are two Expo/React Native apps.

## SheAnswers Order Receiver App

Path:

```text
sheanswers-order-receiver-app/
```

Purpose:

- Restaurant-facing live order receiver.
- Runs on Sunmi Android devices.
- Rings on incoming customer orders.
- Prints receipts.
- Shows ASAP and scheduled orders.
- Lets staff accept, decline, and set estimated ready time.
- Registers Expo/native push tokens for backend notifications.

Important dependencies:

- Expo SDK 54.
- React Native 0.81.
- `expo-updates`.
- `expo-notifications`.
- `@mitsuharu/react-native-sunmi-printer-library`.
- Zustand and TanStack Query.

Common commands:

```powershell
npm start
npm run android
```

EAS profiles:

- `development`: dev client APK.
- `preview`: internal APK with `channel: preview`.
- `production`: Android app bundle.

Build preview APK:

```powershell
eas build --platform android --profile preview
```

Push OTA update to preview:

```powershell
eas update --channel preview --message "message"
```

Notes:

- APK rebuild is required for native changes, new native packages, permissions, assets bundled natively, app config changes, or runtime version changes.
- OTA update is enough for JS/TS UI and logic changes that are compatible with the installed runtime.
- If an EAS update upload fails with a network error, retry the same command. A new APK is not required.

### POS Expo shell (`tables-management/apps/pos-expo`)

The POS Expo app is a delivery shell for the shared web terminal, not a second
POS implementation. To run a slot-driven POS on Android, configure the shell
with the production `terminal.html` URL, build/install the Expo APK, and enroll
the device to the desired `slot_driven` POS. No cloning or feature rewrite is
required.

The shell includes an Android-native printer bridge. It sends the same receipt
bytes produced by the web POS directly over TCP to a saved LAN printer, with
ESC/POS initialization, 80mm raster/bitmap receipts, logo data, and cutter
commands. **Discover LAN** scans the active Wi-Fi subnet on port 9100 and saves
the selected IP and port locally on that device. A normal TCP connection cannot
reliably expose an arbitrary printer MAC address on Android, so IP persistence
is the supported fallback unless a printer-specific discovery protocol is
added.

The APK includes network/Wi-Fi state, camera, microphone, notification,
vibration/wake, Bluetooth, and NFC permissions. Its Android navigation bar
remains visible with dark styling and light controls for predictable cashier
navigation.

Change delivery rules:

- Changes in `web/frontend` are delivered by deploying the web frontend; they
  do not require an APK or EAS Update.
- JavaScript/TypeScript changes inside `apps/pos-expo` can use EAS Update when
  they are compatible with the installed runtime.
- Native modules, native printer integrations, permissions, Expo SDK or React
  Native upgrades, app configuration, native assets, and runtime/channel
  changes require a new APK.

## Restaurant Admin Order App

Path:

```text
restaurant-admin-order-app/
```

Purpose:

- Lightweight mobile/admin view for busy restaurant owners.
- Login with restaurant account.
- Manage customer orders and customer/order details.
- Use the bottom-right DeepSeek owner Assistant widget for availability checks, menu lookups, menu item updates, customer order creation, and online ordering settings.
- Designed for fast scanning and minimal input friction.

Commands:

```powershell
npm start
npm run typecheck
npm run build:preview
```

Notes:

- The Assistant widget uses the backend `POST /api/assistant/chat` endpoint, so `DEEPSEEK_API_KEY` must be configured on the backend.
- The widget shows interactive cards for slots, menu items, and settings instead of plain text only.
- `npm run typecheck` runs TypeScript with a larger Node stack because this app can exceed the default stack on recent Node versions.

## Channels and Updates

Expo channels route OTA updates to compatible builds.

- A build receives updates from the channel baked into that build.
- You cannot assign a channel to an already installed build after the fact.
- To use OTA updates reliably, create builds with the intended channel, for example `preview`.
- `eas update --channel preview` changes JS/UI automatically for installed compatible preview builds after the app checks for updates.
