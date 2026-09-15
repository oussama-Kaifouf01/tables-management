# Product Screens

## Web App

### Login

Authentication for restaurant users.

### Onboarding

Initial restaurant setup after registration. Sets basic identity and operational defaults.

### Dashboard

Daily operating overview:

- Today's bookings.
- Arrivals.
- Request widgets.
- Occupancy metrics.
- Quick actions.

### Floor Plan

Manage:

- Areas.
- Tables.
- Table positions and shapes.
- Bookable flags.
- Online visibility.
- Table combinations.

### Bookings

Manage reservations:

- Request, approved, arrived, seated, left, no-show, canceled, waitlist.
- Timeline/calendar/list views.
- Booking detail panel.
- Guest information.
- Pre-order items where applicable.

### Opening Hours

Defines availability windows:

- `booking`: table reservations.
- `order` or `takeaway`: pickup/collection orders.
- `delivery`: delivery orders.
- Special hours and schedule overrides.

Scheduled orders depend on order/delivery opening hours, not only booking hours.

### Customer Page Settings

Controls public customer page:

- Enable/disable page.
- Reservations.
- Collection orders.
- Scheduled collection orders.
- ASAP behavior is stored on the restaurant.
- Terms, images, logo, custom questions.

### Collections

Restaurant view for customer pickup/delivery orders.

### Orders

Daily order history for pickup/delivery orders:

- Defaults to today and updates live.
- Date picker for previous or future operating days.
- Filters by source: SheAnswers AI, admin app, or manual/customer channels.
- Opens the SheAnswers conversation transcript when an AI-created order is linked to a call.

### POS

Menu and point-of-sale:

- Menu categories/items/variants/modifiers.
- Tables.
- Checkout.
- Receipts.
- Reports.

### SheAnswers

Voice assistant configuration:

- Provision/sync agent.
- Voice preview.
- Agent mode.
- Phone number assignment.
- Diagnostics.

### Assistant Widget

Bottom-right owner chat assistant:

- Checks booking and order availability.
- Lists menu items, variants, modifiers, toppings, and extras.
- Updates menu item price, text, or availability after owner confirmation.
- Creates pickup or delivery customer orders after owner confirmation.
- Renders interactive cards for slots, menu items, and order settings with modals for follow-up actions.

### Settings

Restaurant identity and operational settings:

- Profile.
- Location and GPS.
- Delivery flat fee / per-km fee.
- Public link.
- Receipt logo.
- Features.
- Appearance.
- API keys.
- Notifications.
- Usage.

### Platform Admin

Platform-only operational tooling:

- Agent list.
- Prompt/tools/knowledge management.
- Phone numbers.
- Sunmi diagnostics.
- Twilio diagnostics.
- Ready-time messaging.

## Receiver App

### Orders

Live order queue with filters for ASAP/scheduled and status.

### Order Approval Modal

Accept/decline orders and set estimated ready time. Scheduled orders can be adjusted by minutes and hours.

### Bookings

Booking overview for the restaurant.

### Customers

Customer list/history.

### Settings

Device/app settings, diagnostics, printing, language, and preferences.

## Admin Order App

Single-purpose admin mobile workflow:

- Login.
- Order list.
- Order detail.
- Notes/toppings/extras visibility.
- Busy-admin optimized controls.
