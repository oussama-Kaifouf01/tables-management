# POS and Menu

The POS area manages menu items and order checkout workflows.

## POS Types

- **Standalone counter:** direct counter sales without tables.
- **With tables:** orders are opened from the floor plan.
- **Hybrid:** supports both tables and counter sales.
- **Slot driven:** every order is assigned to a capacity-controlled time slot.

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
