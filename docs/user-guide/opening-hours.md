# Opening Hours

Opening hours control when bookings and orders are allowed.

## Hour Modes

- Booking: table reservations.
- Order or takeaway: pickup/collection orders.
- Delivery: delivery orders.

These modes are separate. A restaurant can be open for bookings but still missing order hours.

## Scheduled Orders

Scheduled pickup orders require `order` or `takeaway` hours.

Scheduled delivery orders require `delivery` hours.

If the customer selects a time outside these hours, the order will be rejected.

## ASAP Orders

ASAP orders use the restaurant timezone and ASAP setting. They can behave differently from scheduled orders, so always check both ASAP settings and order hours.

## Best Practice

For restaurants that accept pickup and delivery on the same schedule, create both:

- Order hours.
- Delivery hours.

## Example

If the restaurant accepts pickup and delivery Monday from 17:00 to 21:30:

- Monday order: `17:00-21:30`.
- Monday delivery: `17:00-21:30`.

