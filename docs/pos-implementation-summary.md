# Ordevo POS Implementation Summary

Last updated: 2026-12-01

## Goal and scope

The work created a focused Ordevo point-of-sale experience from the POS feature that already existed in `tables-management`. The unrelated `restaurant-admin-order-app` was explicitly kept outside this work; it was consulted only where existing business rules were useful.

The target is one shared POS product that can be delivered through several channels:

- the browser at `https://app.sheanswers.com/terminal.html`;
- the management portal at `https://app.sheanswers.com/pos`;
- an installable browser/PWA experience;
- Android and iOS/iPadOS through an Expo native shell;
- desktop/kiosk installations through the web terminal and local hardware services.

The POS remains part of the `tables-management` repository. Its domain logic is not duplicated in a separate native application. The standalone channels load the same React POS and add platform-specific capabilities around it.

## Delivery architecture

### Web and portal

- `/pos` is the authenticated management portal for creating, enabling, disabling, and reviewing separate POS systems. It does not expose order entry.
- `/terminal.html` is the restricted standalone POS entry intended for enrolled counter devices.
- `terminal.html` is the only web route that mounts the sales terminal.
- Per-POS history, analytics, cash drawers, and expenses are available from the management portal and can be filtered by terminal.
- Ordevo Network is limited to linking POS terminals and receiver devices.
- The terminal has its own entry point and offline shell registration.
- Enrolled POS credentials are restricted from navigating into restaurant administration.
- A Chromium-compatible install manifest and icons make the terminal installable as a PWA where supported.

### Expo shell

`apps/pos-expo/` packages the existing terminal in a controlled React Native WebView rather than rewriting the POS UI.

- One React POS implementation remains the source of truth.
- Android and iOS/iPadOS builds are delivered with Expo Application Services (EAS).
- Preview, staging, and production build/update channels are configured.
- Device identity and POS credentials are stored in Expo SecureStore.
- Credentials are restored before the terminal page executes.
- Navigation is limited to the configured POS origin.
- Native-library and permission changes require a new binary; compatible JavaScript shell changes can use EAS Update.

To run the slot-driven POS on Android, use `apps/pos-expo` as the WebView
delivery shell and enroll it to the slot-driven POS. The slot schedule, order
logic, and UI remain in `web/frontend`; the Expo project does not need to be
cloned or rewritten.

Web frontend changes are deployed through the web frontend service. Changes to
the Expo shell itself use EAS Update only when they are runtime-compatible;
native dependencies, permissions, Expo/runtime configuration, native assets,
or channel/runtime changes require a new APK.

Windows currently uses the standalone web/PWA or kiosk route. It is not produced by the Expo iOS/Android shell.

## Secure device enrollment

A cashier terminal does not require access to the complete portal account.

1. An authorized manager creates an unlinked POS configuration in `/pos`, including its name and operating type.
2. The new physical device opens the terminal enrollment screen.
3. It generates a short-lived pairing code and QR link.
4. The manager links that device to the existing POS from `/pos` or Ordevo Network. Scanning the QR opens `/pos` with the code prefilled.
5. The device claims its restricted credentials once.
6. Unlinking or replacing hardware preserves the POS identity, history, sequence, analytics, drawers, and expenses.
7. The browser stores the enrolled device state locally; the Expo shell additionally protects it with SecureStore.
8. The backend scopes device access and synchronization to the assigned restaurant.

POS management also supports soft deletion. Deleted POS systems are hidden from the active list and immediately blocked from terminal API access, but remain in the Trash view with all history and configuration intact. Restoring returns the POS to its previous active, disabled, or unlinked state.

Enrollment supports online approval and preservation of an already enrolled terminal for offline operation. POS devices cannot administer other device enrollments.

Relevant areas:

- `web/frontend/src/pages/TerminalEnrollmentPage.tsx`
- `web/frontend/src/pages/OrdevoNetworkPage.tsx`
- `web/backend/src/api/pos-device/`
- `web/backend/src/middlewares/pos-device-scope.ts`
- `apps/pos-expo/src/nativeCredentials.ts`

## Offline-first data model

The browser terminal uses Dexie/IndexedDB for immediate local operation. The backend uses the repository's Strapi persistence, currently backed by SQLite in the deployed configuration. These databases have separate responsibilities:

- IndexedDB is the terminal's local working store and offline queue.
- The backend database is the authoritative synchronized restaurant record.
- Client request identifiers make retried writes idempotent.
- Ticket edits remain local while the order is being composed.
- Payment/finalization saves the order before receipt printing is attempted.
- Failed synchronization does not erase local POS history.
- Reconnect processing retries queued and stranded orders. The terminal also
  retries every 15 seconds while online, when its window regains focus, and
  when it becomes visible again; recovery does not depend on the browser
  emitting another `online` event.
- Stale server responses are prevented from overwriting newer local state.
- Sync is restaurant-scoped and can also be forced from order history.
- Optional table and booking relationships are normalized before persistence,
  so a counter order cannot be rejected because an offline payload contains an
  empty relation identifier.

This separation avoids treating the backend SQLite database and the terminal's offline cache as competing authorities.

## POS interaction and touchscreen work

The terminal UI was revised for fast counter use and optimistic feedback:

- Touchscreen or mouse interaction mode can be chosen during terminal setup.
- Touch mode uses large full-page visual inputs and numeric pads when letters are unnecessary.
- Hover-only actions were removed or given touch-accessible equivalents.
- Ticket changes render locally without waiting for the backend.
- Animations, blur, and visual transitions were reduced.
- Newly added or duplicated items remain selected.
- Duplicating an item creates an adjacent independent line so identical products can have different extras.
- Item notes open the visual keyboard directly.
- Ticket rows use stronger typography, category colors, category labels, centered pricing, and compact controls.
- Long product names can wrap instead of being truncated.
- The decrement control becomes removal at the final unit instead of showing separate minus and delete controls.
- The redundant global navigation row, `All` category filter, kitchen button, and kitchen-status dot were removed from the selling screen.
- Covers are hidden when cover tracking is disabled.

## Slot-driven POS

`slot_driven` is a fourth POS operating type alongside standalone, table-driven
(`integrated`), and hybrid. It is intended for kitchens and counters that can
accept only a controlled number of orders during each time window.

The manager configures each slot-driven POS independently when creating it in
`/pos`, and can later reopen **Slot schedule** on that POS card: slot length,
default orders per slot, first start time, and final end time. The stored configuration also supports overbooking and individual
capacity overrides keyed by slot. Operating hours may cross midnight.

On `terminal.html`, the visual slot board shows the time, capacity progress,
and `remaining / capacity` for every slot. Selecting a tile pins that slot's
orders on the left. **New order in this slot** creates a separate counter order
in one action; selecting an existing active order reopens it. Multiple orders
in one slot therefore remain independent tickets.

Orders listed beside the selected slot show their item summary and an explicit
**Open**, **Not paid**, or **Paid** state. Selecting an open draft returns to the
selling controls; selecting a submitted order reuses the standard history
detail and lifecycle timeline instead of showing the menu editor.

The current slot is marked by a red **NOW** line and the board scrolls to it
automatically. Elapsed slots remain selectable so their orders can be reviewed,
but they are visibly locked and cannot accept new orders. The backend enforces
the same rule while honoring an offline order's original `openedAt` time when it
is synchronized after the slot has ended.

Every slot-driven order, including a counter sale, stores `slotKey`,
`slotStartAt`, `slotEndAt`, and `slotLabel`. Capacity is checked locally before
offline creation and checked again by the backend during synchronization.
Voided orders do not consume capacity. Unless overbooking is enabled, a full
slot is blocked locally and a concurrent server submission returns HTTP `409
Conflict`. The durable offline payload includes all slot fields.

Slot configuration belongs to the POS device through `slotSettings`, not to
the restaurant globally. Different POS systems may therefore use different
intervals, operating hours, and capacities.

Capacity can count either whole orders or weighted menu items. In weighted
mode the manager names the unit (for example pizzas, trays, or oven spaces),
sets a default weight, and overrides individual products and variants. Decimal
weights are supported, so Baby can consume `0.5`, Regular `1`, and Large `2`.
Zero-weight products do not consume the slot. The terminal shows fractional
usage and prevents additions beyond capacity; the backend repeats the check
during online creation and offline synchronization.

Relevant areas:

- `web/frontend/src/components/pos/POSSlotView.tsx`
- `web/frontend/src/components/pos/POSTerminal.tsx`
- `web/frontend/src/pages/POSManagementPage.tsx`
- `web/backend/src/api/pos-device/`
- `web/backend/src/api/pos/controllers/pos.ts`

### Permissions and deployment

The owner-only `updateSlotSettings` action is registered in
`POS_DEVICE_ACTIONS`. Backend startup reconciles these permissions on every
deployment, even when the permanent permissions migration marker exists. This
prevents new POS-device actions from retaining a stale `403 Forbidden` role
configuration.

The frontend and backend must still run the same release. Before testing a new
endpoint, confirm that its Coolify deployment has status `finished`; an older
backend does not contain the new route even if the frontend already displays
the feature.

## Cashier permissions, staff access, and remote commands

Each POS device has an independent `cashierPermissions` profile managed from
**POS management → Cashier access**. The profile controls order creation and
editing, kitchen submission, payments, voids, refunds, paid-order editing,
history, analytics, revenue, expenses, receipt reprints, printer and print
queue configuration, day lifecycle, cash drawer, menu, and slot settings.
Expense access is split into three independent permissions: create, view, and
edit/delete. A cashier may therefore record an expense without seeing previous
expense records. Expense creation is a dedicated terminal action outside the
analytics screen. The backend records an immutable Strapi `createdAt` timestamp,
and expense history shows that creation date and time. Amounts accept only
positive numeric values with up to two decimal places. Admins configure a
separate preset expense-category list for each POS; the terminal presents it as
a dropdown and always includes an **Other** choice for a custom category. Each POS also has a configurable recent-order visibility
limit (1–1000). Both the cloud response and the terminal's offline cache view
are capped to that POS's newest configured number of orders, while the owner
portal retains full restaurant history.
Cover tracking is also configurable per POS. When disabled, that terminal
hides the guest counter and creates orders without a cover count; the backend
also ignores any cover value submitted by the device. Existing and newly
created POS systems default to tracking covers.
Restricted controls are removed from the terminal UI. Sensitive write actions
are also rejected by the backend for device tokens, so a cashier cannot bypass
the interface by calling the API directly. Owner portal requests are not
restricted by the cashier profile.

Managers can create waiter, cashier, and manager identities with numeric codes.
When at least one identity is enabled, the terminal remains anonymously usable
for normal permitted actions and requests a staff code only when a new order is
created. The verified identity is attributed to that one order as `staffId` and
`staffName`, then discarded so a shared terminal can request the next order's
waiter independently. The backend also rejects device-created orders without a
valid enabled staff identity. Codes and future badge identifiers are stored only as hashes.
Badge identifiers can already be administered, but NFC reader access is
deliberately not implemented until supported hardware is selected.

An owner can remotely request **Print expenses** for a specific active POS.
The backend accepts the request only while a business day is open, snapshots
that POS's expenses since the day was started, stores a durable device command,
and emits a target notification. The terminal also polls, so socket loss does
not lose the command. Expense data is fetched through the authenticated POS
API rather than broadcast over Socket.IO. The terminal acknowledges and
removes the command only after a previously connected USB, serial, or network
printer accepts it; automatic processing never opens a USB chooser.
Legacy day sessions that are open but have no `openedAt` value use their
immutable `createdAt` timestamp as the reporting boundary. When multiple legacy
open sessions exist, expense printing selects the newest one.

## Extras and supplements

Supplement behavior was adapted to the POS without copying the admin-order application UI.

- Extras are hidden from the normal menu catalogue.
- The Extras action is enabled only when the selected ticket line is eligible.
- Activating Extras replaces the catalogue area with eligible extras; it does not open a modal.
- The ticket displays extras as an indented hierarchy beneath their parent item.
- Extra quantities can be changed directly in that tree.
- Each duplicated parent item owns an independent extras selection.
- Checkout and printed receipts include extras, quantities, and their prices.
- Removed/voided item lines are excluded from the customer-facing checkout summary.

## Checkout and payment

- Tipping was removed entirely from checkout and analytics.
- Tax calculation/display was removed from the POS reporting requirements.
- `Cash`, `Card`, and supported wallet tender types remain distinct.
- `Not paid` can finalize an order without falsely recording a payment.
- Unpaid orders receive a visible red status and can be paid later from history.
- Cash change is calculated from the actual order balance.
- Checkout uses the same item/extras totals as the ticket and receipt flow.
- The final confirmation modal was removed so finalization can continue directly into printing.

## Order history and lifecycle

The POS includes a same-day history screen with operational actions:

- inspect order and payment details;
- identify unpaid orders and take payment later;
- cancel/refund an order or cancel a specific item;
- modify and reprint where allowed;
- inspect kitchen/submission state;
- force synchronization for an order that has not reached the backend;
- view a lifecycle timeline based on detailed audit events, with stable order timestamps as fallback anchors.

The **Force sync** action drains the terminal's durable write queue and then
refreshes cloud-backed history and reports. It reports whether synchronization
completed, whether the device is offline, or how many changes remain queued for
automatic retry. A history entry whose identifier is still local displays
`Saved locally`; it is not yet available to another device or to restaurant-wide
cloud analytics.

Every newly synchronized order records the immutable paired POS device ID and a
display-name snapshot. An enrolled terminal sees its own history by default;
an administrator can use **All POS systems** or filter history and analytics by
an individual terminal. Records created before terminal attribution was added
remain visible to administrators as legacy/unassigned records.

### Business-day lifecycle and numbering

- A POS business day must be explicitly started after confirmation.
- All orders are attached to that business-day session until it is closed, so a
  bar can continue operating past midnight without splitting its sales block.
- Closing the day stores its sales summary and blocks creation of new orders.
- Reopening continues the same session and its last order number.
- Starting a new day creates a new session and resets numbering to 1.
- Restaurant settings can disable order numbers, use one shared sequence, or
  use independent alphabetic sequences per paired device (`A1`, `A2`, `B1`,
  `B2`, and so on).
- Order labels are displayed in the selling screen, history, print queue,
  kitchen ticket, and customer receipt.

Lifecycle timestamps are designed as camera replay anchors. They can represent events such as order creation, submission, payment, item cancellation, refund, and order cancellation.

## Reports, expenses, and cash drawer

POS reporting was simplified around operational cash rather than tax/tip accounting:

- an administrator using the portal sees restaurant-wide cloud data aggregated
  from every paired POS, rather than analytics for the Mac/browser itself;
- locally saved orders appear in those reports only after the originating POS
  successfully synchronizes them;
- tax and tip totals were removed;
- cover counts respect the restaurant's cover-tracking preference;
- starting cash can be entered when opening the cash drawer;
- cash sales affect expected drawer cash;
- card and wallet payments do not enter the physical cash drawer;
- cash-paid expenses reduce expected drawer cash automatically;
- opening float, payments, expenses, expected cash, and variance are attributed
  to an individual paired POS drawer, allowing multiple drawers to remain open
  and reconcile independently;
- expenses support create, edit, and delete operations;
- top-selling products are available with a category grouping option;
- cash variance is calculated from starting cash, cash movements, expenses, and the declared closing amount.

Relevant backend model: `web/backend/src/api/pos-expense/`.

## Camera replay

The design supports multiple replay providers selected per POS device.

### Imou cloud provider

The backend supports:

- saving an Imou App ID, App Secret, and data center;
- listing cameras available through the Imou Open Platform account;
- selecting the camera associated with the POS through POS configuration;
- previewing the selected camera;
- retrieving replay around lifecycle timestamps.

This path requires valid Imou Open Platform credentials and camera/API capabilities. A local RTSP address alone cannot provide historical replay unless something records the stream.

### Local RTSP recorder

`apps/pos-recorder/` is a small authenticated localhost/LAN companion:

- accepts an RTSP camera URL;
- starts recording when the first order item is entered;
- stops 30 seconds after submission by default;
- uses bundled FFmpeg on supported macOS and Windows installations;
- stores recordings outside the web browser;
- returns authenticated local replay URLs to the POS.

The service defaults to `127.0.0.1:17871`. Binding it to the LAN requires firewall restrictions and a trusted HTTPS reverse proxy; it must not be exposed directly to the public internet.

## Receipt and kitchen printing

The printing work supports both browser-connected USB printers and raw ESC/POS network printers.

### Printer paths

- USB thermal printing can use browser/native USB capabilities where the platform supports them.
- Network printers use raw ESC/POS over TCP, normally port `9100`.
- Browsers cannot freely scan or open arbitrary LAN sockets, so `apps/pos-recorder/` also provides authenticated discovery, connectivity checks, and print forwarding for network printers.
- Android/iOS native printing still depends on the printer transport and any required vendor/native module; the shared receipt data and layouts remain reusable.

### Receipt behavior

- Visual USB and network receipts use matching receipt content/layout rules.
- Receipts use large, bold, readable thermal-printer typography.
- Email, redundant `Receipt` status text, service/counter-sale text, duplicate logo/name branding, and subtotal were removed where requested.
- The customer receipt shows the total, item prices, extras quantities/prices, order number, date, and order time.
- Categories are printed so identically named products from different menu categories remain distinguishable.
- Category/item relationships use indentation.
- A customer receipt and an immutable kitchen ticket are prepared as one paired printer job with a cut between them.
- The kitchen ticket is marked printed only after successful physical output and is intended to print once.
- Customer receipts can be reprinted independently.
- Failed customer receipt retries do not incorrectly repeat a confirmed kitchen ticket.
- Durable print retry logic handles temporary USB disconnects and printer-lid recovery.
- Daily order numbers are preserved through offline synchronization and reset with the restaurant's end-of-day sequence.

The kitchen ticket is preparation-focused; the customer receipt is payment-focused. Kitchen displays are expected to show only submitted orders.

Relevant areas:

- `web/frontend/src/lib/pos/receiptPrinter.ts`
- `web/frontend/src/components/pos/POSCheckoutModal.tsx`
- `apps/pos-recorder/server.mjs`
- receipt settings and layouts in the restaurant backend/frontend settings

## Hardware and legacy terminal decisions

The evaluated legacy counter machine has Windows 7 SP1, a 32-bit Intel Atom around 1.66 GHz, and 4 GB RAM.

- Modern Windows/Expo tooling is not a reliable target for this machine.
- The preferred lightweight Linux option was antiX 32-bit with IceWM.
- Q4OS Aquarius 32-bit with Trinity was identified as a more Windows-like alternative.
- Before installation, live-boot testing should cover graphics, touchscreen, Ethernet, USB, printer, and the actual terminal page.
- CUPS can manage a USB thermal printer on Linux.
- A USB NFC reader in HID/keyboard mode is the simplest portable choice.
- A PC/SC NFC reader requires `pcscd`, `pcsc-tools`, and `libccid`, plus a local bridge because an ordinary webpage cannot directly use PC/SC.
- Contactless bank-card payment terminals are different from generic NFC readers and require a certified payment provider integration.
- Android-x86 was not recommended for this old computer because 32-bit browser support and device drivers are uncertain. New Android POS hardware can use the Expo shell and direct native/network printer integration.

The known XPrinter was moved onto the restaurant LAN at `192.168.100.136`; printer addresses should remain configurable per device rather than hard-coded into the application.

## Important repository locations

| Path | Responsibility |
| --- | --- |
| `web/frontend/src/pages/POSPage.tsx` | Main POS page and navigation |
| `web/frontend/src/components/pos/` | Terminal, ticket, menu, checkout, reports, and visual inputs |
| `web/frontend/src/lib/queries/usePOS.ts` | Optimistic/offline POS operations and synchronization |
| `web/frontend/src/lib/db/database.ts` | Local IndexedDB/Dexie persistence |
| `web/frontend/src/lib/pos/receiptPrinter.ts` | Receipt generation and printer transports |
| `web/frontend/src/lib/pos/localVideoRecorder.ts` | Local recorder client |
| `web/frontend/src/pages/TerminalEnrollmentPage.tsx` | Standalone terminal pairing |
| `web/frontend/src/pages/OrdevoNetworkPage.tsx` | Devices, printer/video provider, and camera configuration |
| `web/backend/src/api/pos/` | POS orders, history, reports, cash, expenses, and Imou APIs |
| `web/backend/src/api/pos-device/` | Restricted device enrollment and identity |
| `apps/pos-expo/` | Expo Android/iOS delivery shell |
| `apps/pos-recorder/` | RTSP recorder and LAN ESC/POS bridge |

## Current limitations and follow-up work

- Verify the complete terminal flow on the selected 32-bit Linux browser before deploying the legacy Atom machine.
- Complete native printer/NFC adapters for each Android/iOS hardware model that cannot use HID or the LAN bridge.
- Validate Imou replay against a real Open Platform application, account region, camera model, and recording plan.
- Keep local recordings under a retention/storage policy; remote Coolify storage requires secure upload, tenant isolation, and deletion rules.
- Treat card refunds as provider workflows once a real payment processor is connected; changing an internal payment status is not itself a financial refund.
- Run end-to-end acceptance checks for offline ordering, midnight/end-of-day numbering, reconnect synchronization, paired cutting, kitchen-ticket print-once behavior, customer reprints, printer recovery, and cash reconciliation on production hardware.

## Design decisions to preserve

1. `tables-management` is the POS source of truth; do not move this work into `restaurant-admin-order-app`.
2. Keep one shared React POS rather than separate platform-specific business logic.
3. Keep draft interactions local and optimistic; network latency must not make the ticket blink or revert.
4. Save the order durably before printing and keep printing retryable independently of order synchronization.
5. Keep kitchen printing immutable/print-once while allowing customer receipt reprints.
6. Never expose RTSP credentials, printer sockets, recorder ports, or device secrets publicly.
7. Preserve restaurant and device scoping for every offline synchronization and hardware operation.
