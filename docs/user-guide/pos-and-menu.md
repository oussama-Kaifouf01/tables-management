# POS and Menu

The POS area manages menu items and order checkout workflows.

## POS Types

- **Standalone counter:** direct counter sales without tables.
- **With tables:** orders are opened from the floor plan.
- **Hybrid:** supports both tables and counter sales.
- **Slot driven:** every order is assigned to a capacity-controlled time slot.
- **Order receiver:** collection/delivery queue, without counter sales, tables or slots.

## Web Order Receiver

Open the enrolled **Order receiver** terminal at `/terminal.html`. This web type
does not change the native SUNMI V2S application.

- **Now** shows actionable requests and accepted orders. **Scheduled** separates
  future requests using the restaurant's preparation lead time. **All orders**
  uses the chosen date. Search by customer, phone or order number; filter collection/delivery.
- Tap a card for items, options, notes, contact details and delivery address.
  Acceptance opens the ready-time controls: minutes for ASAP, custom date/time
  controls for scheduled orders. Cancel, decline and no-show require confirmation.
- Completed, no-show and canceled cards remain visible in compact form with
  number and price. Tablets use two columns; large screens use four active lanes
  and three narrow terminal-status lanes.
- Numbers are assigned by the backend per restaurant, not by card position.
  **End day** resets the counter to zero after confirmation. Existing assignments
  stay unchanged; the next newly numbered order receives 1. Unfinished orders remain.
- **Settings** includes local printer connections using the shared POS printer
  setup, or a SUNMI NT311 serial number with save/bind/test controls; automatic
  printing on acceptance; kitchen/customer copies; 0–3 additional customer copies
  automatically or after confirmation; ready-time printing; alerts; refresh rate;
  opening queue; Italian/English; and shared light/dark/system themes.
- ASAP availability can follow opening hours, be manually open/paused, or open
  for a selected duration. This updates the restaurant's existing availability fields.
- Enable browser sound once after opening the terminal. Due requests repeat their
  alert until silenced; newly received future requests alert once. Browser background
  suspension and vibration support depend on the device/browser.

### Printer status and duplicate prevention

Automatic tickets have stable per-device/order/kind/copy identifiers. Web receiver
jobs are drained separately from counter POS jobs. Failed or uncertain local jobs
require an explicit retry; reprinting asks the operator to check the printer first.
System printing must be started with a tap from the queue. Kitchen tickets omit
delivery charges/discounts, while customer receipts include them.

SUNMI **queued** is not proof of printing: only the signed device callback confirms
a cloud job. A saved serial number is not proof of a successful SUNMI binding.
Binding errors are shown rather than presented as successful links. Credentials
remain on the backend. No physical-printer or live EU account test is implied by
the automated UI tests.

### Deployment and current boundaries

Deploy backend and frontend together: the web receiver uses `/api/pos/receiver/*`
routes and new `receiver-state` / `receiver-ticket` collections. Backend bootstrap
grants authenticated route actions; controllers also enforce restaurant/device
ownership and cashier permissions for changes. Concurrent receiver transitions
check the expected status under a database lock.

Receiver preferences are saved per restaurant/terminal in this browser. Local
printer connection details continue to use the shared POS printer store. Keep the
terminal open for browser-driven automatic printing; this is not a background
server print worker. Native reservation/customer/analytics screens and native
specialized receipt templates are not cloned by this order-only web workflow.
The existing SUNMI binding service and device polling protocol are reused; EU
capability activation and the physical printer connection must still be verified
against the actual account/device before calling cloud printing production-ready.

## Using a Slot-Driven POS

Create the POS from **POS management**, select **Slot driven**, then choose the
slot length, number of orders allowed per slot, first start time, and final end
time. Link it to a physical device using the normal terminal code or QR.

The terminal displays today's slots visually. A value such as `3/10 left`
means that three more orders can be accepted from a capacity of ten. Tap a slot
to display its orders in the left panel, then tap **New order in this slot**.
Tap an existing active order in the panel to reopen it.

Counter orders also consume one place in the selected slot. A full slot cannot
accept another order unless overbooking is enabled. This is checked offline and
again by the server after reconnection.

## Menu Structure

Menus can include:

- Categories.
- Items.
- Variants.
- Modifiers.
- Toppings/extras.

## Menu Items

Each item can include:

- Name.
- Description.
- Price.
- Category.
- Availability.
- Options/modifiers.

## Toppings and Extras

Toppings and extras should be configured as options or modifiers under the parent item. They should not be created as standalone items unless the restaurant sells them independently.

## Customer Orders and Menu IDs

Public ordering and SheAnswers use live menu item ids. If a menu item is changed or removed, the voice agent and customer page should use the updated live menu.

## Checkout

The POS supports order review, payment, receipt output, and reporting workflows depending on enabled features.
