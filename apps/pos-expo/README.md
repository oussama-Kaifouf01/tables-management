# Ordevo POS Expo shell

This is the Android/iOS/iPadOS delivery shell for the existing React POS at `terminal.html`. It deliberately does not duplicate the POS feature code.

The Android build includes native local-network printing: direct TCP ESC/POS
output for compatible Xprinter, Epson, Sunmi, and generic printers; 80mm visual
receipts as monochrome raster/bitmap data with the configured logo; automatic
cut commands; and **Discover LAN**, which scans the active Wi-Fi subnet for
port 9100 printers and saves the selected host/port in the terminal settings.
The web POS uses this bridge inside the APK and retains the companion/browser
fallback elsewhere.

## One-time Expo.dev setup

1. Run `npm install` in this directory.
2. Authenticate with `npx eas login`.
3. Run `npx eas init` and select or create the `ordevo-pos` Expo project.
4. Put the returned project id in `.env` locally and in the repository secret `EAS_PROJECT_ID` for GitHub delivery.
5. Create development, preview, and production environment values for `EXPO_PUBLIC_POS_URL`.
6. Replace the placeholder `ascAppId` in `eas.json` after creating the App Store Connect application.
7. Add an Expo access token to the repository secret `EXPO_TOKEN`.

## Delivery

- `npm run build:preview`: internal Android/iOS install builds on the preview channel.
- `npm run build:staging`: restaurant acceptance builds.
- `npm run build:production`: store-ready binaries.
- `npm run update:preview`: OTA shell update for compatible preview binaries.
- `npm run update:production`: OTA shell update for compatible production binaries.
- `npm run submit:production`: submit the latest binaries to Google Play and App Store Connect.

Native-library or permission changes require a new binary and application version. The TCP printer bridge, permissions, Expo plugins, and navigation-bar integration therefore require a new APK. JavaScript-only shell changes may be delivered through EAS Update when the runtime version is compatible.

The Android navigation bar stays visible with a dark background and light
controls so cashier back/home navigation is never hidden. Notifications are
requested at startup; camera and microphone permissions are available for
features that use them and should be requested when those features open.

The shell stores the enrolled POS JWT and device identity in SecureStore and restores them into the POS WebView before the page executes. The WebView only allows navigation within the configured POS origin.
