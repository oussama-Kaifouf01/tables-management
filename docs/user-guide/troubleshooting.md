# Troubleshooting

## ASAP Orders Work but Scheduled Orders Fail

Most likely cause: missing `order` or `delivery` opening hours for that day.

Check:

1. Opening Hours page.
2. Pickup/collection has `order` hours.
3. Delivery has `delivery` hours.
4. Customer selected a time inside those hours.

## Customer Cannot Place Delivery Order

Check:

- Delivery opening hours exist.
- Delivery address is filled in.
- If per-km fee is used, restaurant GPS is configured.
- If per-km fee is used, customer GPS/map location is provided.
- If flat fee is used, GPS should not be required.

## SheAnswers Says It Cannot Place an Order

Check:

- SheAnswers ordering is enabled.
- Customer page collection orders are enabled.
- ASAP or scheduled order settings are enabled as needed.
- Menu is available.
- Opening hours match the requested time.
- Agent was synced after settings changed.

## Order Does Not Ring on Receiver App

Check:

- Device is logged in.
- Internet is connected.
- Notification permissions are granted.
- Volume is up.
- App was opened recently to register push tokens.
- Backend diagnostics for push/notification errors.

## Printer Does Not Print

Check:

- Device is a supported Sunmi device.
- App has printer/native permissions.
- Printer paper is loaded.
- Try restarting the app.
- Check diagnostics.

## EAS Update Fails During Upload

If the export succeeds but upload fails to Expo or Google storage, retry the same command.

```powershell
eas update --channel preview --message "message"
```

This is usually a network issue and does not require rebuilding the APK.

## Changes Are Not Visible in the App

For web/backend:

- Confirm deployment finished.
- Refresh the browser.
- Check production endpoint.

For Expo apps:

- Confirm the update was published to the correct channel.
- Fully close and reopen the app.
- Confirm the installed build uses that channel.
- Rebuild only if the change requires native/runtime changes.

