# Backend API

The backend lives in `backend/` and is a Strapi 5 application.

## Structure

| Path | Purpose |
| --- | --- |
| `src/api/*` | Content types, controllers, routes, services |
| `src/api/booking/controllers/public-booking.ts` | Public reservation/order APIs |
| `src/api/she-answers` | Voice agent provisioning, sync, diagnostics, admin tools |
| `src/services` | SheAnswers, Twilio, FCM, Sunmi, prompt, knowledge, utilities |
| `src/index.ts` | Bootstrap, permissions, WebSocket/MCP middleware |
| `config/` | Strapi server/database/admin config |

## Important Public APIs

| Endpoint | Purpose |
| --- | --- |
| `GET /api/public/availability` | Reservation availability |
| `POST /api/public/reservations` | Create public reservation |
| `GET /api/public/menu` | Public menu for order flow |
| `GET /api/public/order-settings` | Ordering flags and delivery settings |
| `GET /api/public/order-availability` | Scheduled order slots |
| `GET /api/public/delivery-quote` | Delivery fee quote |
| `POST /api/public/orders` | Create public customer order |
| `GET /api/public/orders/:documentId/status` | Public order status |
| `POST /api/public/she-answers-pre-call` | ElevenLabs pre-call prompt override |

## Authenticated Owner APIs

| Endpoint | Purpose |
| --- | --- |
| `GET /api/restaurants/me` | Current user's restaurant |
| `GET /api/restaurants/me/usage` | Plan usage |
| `POST /api/she-answers/provision` | Provision voice agent |
| `POST /api/she-answers/sync` | Sync voice agent tools/prompt/knowledge |
| `GET/PATCH /api/she-answers/agent-config` | Owner voice agent settings |

## Platform Admin APIs

Platform admin endpoints are under:

```text
/api/she-answers/admin/*
```

Access is checked against `PLATFORM_ADMIN_EMAILS` or `PLATFORM_ADMIN_EMAIL`.

## Order Scheduling Rules

Scheduled orders are validated against opening hours by fulfillment:

- Pickup/collection uses opening-hour modes `order` or `takeaway`.
- Delivery uses opening-hour mode `delivery`.
- ASAP orders use the restaurant timezone and can bypass the scheduled opening-hour match when ASAP is enabled.

Times passed to public order APIs should be `HH:MM` for scheduled orders.

## Delivery Fees

The system supports two delivery pricing modes:

- `deliveryFlatFee`: fixed delivery amount. No GPS required.
- `deliveryChargePerKm`: distance-based fee. Requires restaurant origin coordinates and customer coordinates.

If `deliveryFlatFee > 0`, it takes precedence over per-km charging.

## SheAnswers Tool Payload Rules

The voice `create_order` tool must send:

- `restaurantSlug`: string.
- `bookingKind`: `"order"`.
- `fulfillmentMethod`: `"pickup"` or `"delivery"`.
- `asap`: boolean for ASAP orders.
- `date`, `time`: scheduled orders only, `YYYY-MM-DD` and `HH:MM`.
- `guestName`, `guestPhone`.
- `preOrderItems`: JSON string array, not a native array.

Example:

```json
"[{\"menuItemDocumentId\":\"abc123\",\"quantity\":2,\"notes\":\"No onions\"}]"
```

