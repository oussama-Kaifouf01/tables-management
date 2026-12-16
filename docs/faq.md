# FAQ

## Do I need to rebuild the APK for every change?

No. Use EAS Update for compatible JS/TS changes. Rebuild the APK/AAB for native dependencies, permissions, SDK/runtime changes, app config changes, or channel/runtime changes.

## What is the difference between development, preview, and production builds?

- Development: dev client, debugging, local iteration.
- Preview: internal testing build, usually APK, can receive preview OTA updates.
- Production: release build, usually app bundle for stores or production distribution.

## What is EAS Update?

EAS Update ships compatible JavaScript/assets to an installed Expo app over the air. It does not replace the native binary.

## How do I run a slot-driven POS as an Android app?

Use `apps/pos-expo` as the Android shell for the shared `terminal.html` POS,
configure its POS URL, install an APK, and enroll the device to the desired
slot-driven POS. The web POS is not cloned into a separate native app.

Web POS changes in `web/frontend` are deployed through Coolify. Expo-shell
JavaScript changes can use EAS Update when compatible with the installed
runtime. Native modules, permissions, Expo/React Native upgrades, app config,
native assets, and runtime/channel changes require a new APK.

## Can I assign a channel to an existing build?

No. The channel is baked into the build. Create a new build with the intended channel.

## Why did EAS Update fail after export?

If the export succeeded but upload failed to `api.expo.dev` or Google storage, it is usually a network/upload issue. Retry the same `eas update` command. A new APK is not required.

## Why do ASAP orders work while scheduled orders fail?

ASAP orders can bypass the scheduled opening-hour check when ASAP is enabled. Scheduled orders must match `order` or `delivery` opening hours for the requested date/time.

## What format should SheAnswers use for scheduled order time?

`HH:MM`, for example `20:00`.

## What format should SheAnswers use for `preOrderItems`?

A JSON string array.

Example:

```json
"[{\"menuItemDocumentId\":\"abc123\",\"quantity\":1}]"
```

## How do flat and per-km delivery fees work?

- Flat: set `deliveryFlatFee`; no GPS required.
- Per-km: set `deliveryChargePerKm`; restaurant GPS and customer GPS are required.
- If both are set, flat fee takes precedence.

## Where are public customer page settings?

In the web app under customer page/booking page settings. Backend type is `booking-page-config`.

## Where do I debug SheAnswers tool failures?

Use platform admin SheAnswers diagnostics. Look at tool name, request payload, status, and response error.

## Does the repo have MCP?

Yes:

- Local Playwright MCP in `.mcp.json`.
- Backend SSE MCP at `/mcp/sse`.

The backend MCP should get auth before being treated as production-safe.
