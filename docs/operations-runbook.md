# Operations Runbook

## Deploying Web/Backend Changes

1. Commit changes.
2. Push to GitHub.
3. Let Coolify deploy the relevant service.
4. Verify public endpoints after deploy.

## Backend Upload Persistence

Menu item and category pictures are uploaded through Strapi and stored in the backend container at:

```text
/app/public/uploads
```

Coolify must persist that path on the backend application (`isk0okwgw0o888440cssskwg`). In Coolify, open the backend app and add persistent storage:

```text
Name: strapi-uploads
Mount path: /app/public/uploads
```

Keep `STRAPI_PUBLIC_URL=https://api.sheanswers.com` set on the backend environment so public ordering pages can render uploaded `/uploads/...` images after deployment.

Useful checks:

```powershell
git status --short
git log -1 --oneline
```

Production order settings:

```powershell
node -e "fetch('https://api.sheanswers.com/api/public/order-settings?slug=wallace-asti').then(r=>r.json()).then(j=>console.log(JSON.stringify(j,null,2)))"
```

## EAS Update

Use for compatible JS/TS changes in Expo apps:

```powershell
eas update --channel preview --message "message"
```

If upload fails with Expo/Google network errors, retry. APK rebuild is not required for upload/network failures.

## APK Builds

Preview APK:

```powershell
eas build --platform android --profile preview
```

Production Android App Bundle:

```powershell
eas build --platform android --profile production
```

Rebuild the APK/AAB for:

- Native dependency changes.
- Expo SDK/runtime changes.
- Permission changes.
- App config changes.
- Native assets required at install time.
- Channel/runtime changes.

## Making a Restaurant Available for Orders

Check:

1. `restaurant.acceptAsapOrders` for ASAP.
2. `bookingPageConfig.allowCollectionOrders`.
3. `bookingPageConfig.allowScheduledCollectionOrders`.
4. Opening hours with `mode=order` for pickup.
5. Opening hours with `mode=delivery` for delivery.
6. SheAnswers `sheAnswersAllowOrders` for phone orders.

## Scheduled Order Debug Checklist

If ASAP works but scheduled orders fail:

1. Check `/api/public/order-availability`.
2. Confirm the date has `order` or `delivery` opening hours.
3. Check `create_order` debug logs.
4. Confirm `time` is `HH:MM`.
5. Confirm `preOrderItems` is a JSON string for SheAnswers.

## Delivery Fee Setup

Flat fee:

- Set `deliveryFlatFee`.
- Set `deliveryChargePerKm` to 0.
- GPS is not required.

Per-km fee:

- Set `deliveryFlatFee` to 0.
- Set `deliveryChargePerKm`.
- Configure restaurant latitude/longitude.
- Customer must provide GPS/map pin.

## SheAnswers Agent Sync

Normal sync:

```text
POST /api/she-answers/sync
```

If full sync fails, use platform admin endpoints to update prompt/tools/knowledge separately.

## Known Operational Notes

- Public MCP route exists at `/mcp/sse`; do not expose it as a trusted production automation surface until auth is added.
- Backend local `npm ci` may take time because Strapi has a large dependency graph.
- Frontend Vite build may warn about large chunks and font assets; these warnings are not necessarily build failures.

