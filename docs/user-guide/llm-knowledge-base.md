# TablesManagement User Support Knowledge Base

Purpose: this file is designed for retrieval by an LLM support assistant. It explains user-facing behavior, workflows, and troubleshooting. Do not include secrets.

## Product Summary

TablesManagement is a restaurant operations system for reservations, floor plans, customer management, opening hours, online booking pages, pickup/delivery orders, POS/menu workflows, SheAnswers voice ordering, and mobile order receiving/printing.

The system includes:

- Web admin app for restaurant staff.
- Public customer page for bookings and orders.
- Backend API powered by Strapi.
- SheAnswers voice assistant powered by ElevenLabs.
- Web and admin mobile Assistant powered by DeepSeek for owner/staff chat actions.
- Receiver mobile app for alerts, printing, accepting, and declining orders.
- Admin mobile app for lightweight order management.

## Key Terms

- Restaurant: the tenant/business account.
- Booking: table reservation.
- Customer order: pickup or delivery food order.
- ASAP order: order wanted as soon as possible.
- Scheduled order: order wanted at a specific date/time.
- Collection: pickup.
- Delivery: order delivered to customer address.
- Opening hour mode booking: reservation availability.
- Opening hour mode order/takeaway: pickup/collection order availability.
- Opening hour mode delivery: delivery order availability.
- Flat delivery fee: fixed delivery price.
- Per-km delivery charge: distance-based delivery price requiring GPS.

## Getting Started Answer

To start using the system, log in, complete onboarding, configure restaurant profile, timezone, address, opening hours, tables, customer page settings, menu/POS if needed, and SheAnswers if using phone ordering. Install and log into the receiver app if staff need live order alerts and printing.

## Daily Workflow Answer

At the start of service, check the Dashboard, Bookings, Collections, and receiver app. Approve reservation requests, accept or decline order requests, set estimated ready times, print tickets, and update statuses as guests arrive or orders are completed.

## Booking Workflow

Bookings are reservations. Staff can create, approve, cancel, and update bookings. Booking statuses include request, approved, arrived, seated, left, no-show, canceled, and waitlist. Table assignment uses the floor plan and conflict checks.

## Customer Order Workflow

Customer orders can be ASAP or scheduled, pickup or delivery. Staff review item details, selected options, toppings/extras, notes, customer details, requested ready time, and delivery information. Staff can accept with an estimated ready time or decline.

## Assistant Workflow

The bottom-right Assistant widget lets owners or staff chat with an AI assistant from the web admin app and the admin mobile app. It can check booking/order availability, look up menu items, update menu items, create customer orders, and change order settings such as ASAP, pickup, scheduled pickup, and delivery fees. It renders interactive cards for slots, menu items, and settings, with modals for follow-up actions. The assistant must ask for explicit confirmation before saving a menu change, order settings change, or creating an order. Orders created by the assistant use the same backend flow as customer-page/admin-app orders, so normal order validation, receiver alerts, printing, and status updates apply.

## Scheduled Order Rules

Scheduled pickup orders require opening hours with mode `order` or `takeaway`. Scheduled delivery orders require opening hours with mode `delivery`. Booking hours alone are not enough. Scheduled order time format is `HH:MM`.

If ASAP orders work but scheduled orders fail, check order/delivery opening hours for the selected day.

## ASAP Order Rules

ASAP orders require the restaurant setting `acceptAsapOrders` to be enabled. ASAP orders use the restaurant timezone and do not require the customer to choose a scheduled time.

## Public Customer Page

The public page lets customers book tables and place pickup/delivery orders if enabled. Settings control whether the page is active, whether reservations are allowed, whether collection orders are allowed, whether scheduled collection is allowed, and whether terms/custom questions/images are shown.

## Delivery Fee Rules

There are two delivery fee modes:

1. Flat delivery fee: set `deliveryFlatFee`. Customer does not need GPS.
2. Per-km delivery charge: set `deliveryChargePerKm`. Restaurant GPS and customer GPS are required.

If both flat and per-km values are set, flat fee takes priority.

## SheAnswers Voice Assistant

SheAnswers can answer questions, check availability, create reservation requests, read the live menu, and place pickup/delivery orders. It uses live backend tools and should not invent menu items, toppings, extras, prices, or availability.

For orders, SheAnswers should:

- Call get_menu before discussing menu items.
- Call check_order_settings for ASAP.
- Call check_order_availability for scheduled orders.
- Send scheduled time as `HH:MM`.
- Send preOrderItems as a JSON string array.
- Put toppings/extras/options under the parent item in selectedOptions.
- Ask for GPS only when per-km delivery is configured.

## Mobile Receiver App

The receiver app is used by restaurants to receive orders, ring on new orders, print tickets, and accept or decline orders. It should be kept open during service. If alerts fail, check internet, app login, notification permission, device volume, and push token registration.

## POS and Menu

The POS manages categories, menu items, variants, modifiers, toppings, extras, checkout, receipts, and reports. Toppings and extras should be configured as options/modifiers under parent items unless they are sold independently.

## Opening Hours FAQ

Question: Why can customers book tables but not schedule orders?
Answer: Booking hours and order hours are separate. Add order hours for pickup and delivery hours for delivery.

Question: What day numbering is used?
Answer: 1 is Monday through 7 is Sunday in backend opening-hour records.

Question: What time format should staff use?
Answer: User-facing screens show normal time labels. Backend/tool payloads use `HH:MM`.

## Delivery FAQ

Question: Can we charge exactly 3.99 euro for delivery?
Answer: Yes, use a flat delivery fee of 3.99. Do not use per-km charging for a fixed delivery fee.

Question: Why is GPS required?
Answer: GPS is required only for per-km delivery calculation, not for flat fees.

## SheAnswers Troubleshooting

Question: SheAnswers cannot place a scheduled order.
Answer: Check order/delivery opening hours, scheduled order availability, time format, menu item ids, and SheAnswers diagnostics.

Question: SheAnswers sends malformed item data.
Answer: Ensure preOrderItems is a JSON string array and selected options are nested under the parent menu item.

Question: Should the prompt say preOrderItems is a native array?
Answer: No. For ElevenLabs tool calls it should be a JSON string array.

## Receiver App Troubleshooting

Question: The receiver app does not ring.
Answer: Check volume, notification permission, internet connection, login session, and push token registration. Reopen the app to refresh registration.

Question: Printing does not work.
Answer: Confirm the device supports Sunmi printing, paper is loaded, permissions are granted, and the order contains printable items.

## EAS Update FAQ

Question: Do we need a new APK for every update?
Answer: No. Use EAS Update for compatible JS/UI changes. Rebuild APK for native dependency, permission, app config, SDK/runtime, or channel changes.

Question: EAS update upload failed after export. What should I do?
Answer: Retry the same EAS update command. Network upload failures do not require an APK rebuild.

## Recommended Support Style

Support answers should be concise and action-oriented. Ask for restaurant name/slug, date, time, order type, and screenshots/logs only when needed. Avoid exposing internal secrets or raw tokens.
