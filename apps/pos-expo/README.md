# Ordevo POS Expo shell

This is the Android/iOS/iPadOS delivery shell for the existing React POS at `terminal.html`. It deliberately does not duplicate the POS feature code.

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

Native-library or permission changes require a new binary and application version. JavaScript-only shell changes may be delivered through EAS Update when the runtime version is compatible.

The shell stores the enrolled POS JWT and device identity in SecureStore and restores them into the POS WebView before the page executes. The WebView only allows navigation within the configured POS origin.
