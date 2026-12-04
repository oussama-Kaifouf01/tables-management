# Backend API

The backend lives in `web/backend/` and is a Strapi 5 application.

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
| `GET /api/public/customer-profile` | Returning-customer lookup by phone for saved delivery addresses |
| `POST /api/public/pwa-installs` | Track restaurant customer-page PWA install/launch and optional customer identity |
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
| `GET /api/she-answers/conversations` | Owner call history, including time-window links to SheAnswers-created bookings and customer orders |
| `POST /api/she-answers/admin/sync-all` | Platform-admin bulk sync for all provisioned SheAnswers agents |
| `GET /api/pwa-installs/me` | Owner report for their restaurant customer-page PWA installs |
| `POST /api/assistant/chat` | DeepSeek-backed owner assistant. Proxies LLM calls server-side and executes scoped tools |
| `POST /api/pos-device-enrollment/approve` | Approve the one-time code shown by a standalone POS |
| `GET /api/pos-devices` | List enrolled POS terminals |
| `POST /api/pos-devices` | Create an unlinked POS, including optional slot settings |
| `POST /api/pos-devices/:id/status` | Enable or disable a linked POS |
| `POST /api/pos-devices/:id/slot-settings` | Update a slot-driven POS schedule and capacity |
| `POST /api/pos-devices/:id/access` | Update cashier permissions, recent-order visibility limit, and hashed staff credentials |
| `POST /api/pos-devices/:id/commands/print-expenses` | Queue a durable expense-list print on a specific POS during an open business day |
| `POST /api/pos-devices/:id/trash` | Soft-delete a POS while preserving its data |
| `POST /api/pos-devices/:id/restore` | Restore a soft-deleted POS |
| `POST /api/pos-devices/:id/revoke` | Revoke a terminal and invalidate its device token |

## POS Device Enrollment

Standalone terminals start with `POST /api/pos-device-enrollment/start` and poll `POST /api/pos-device-enrollment/status`. Both are public but require the unguessable enrollment session secret returned at start; the six-digit approval code expires after ten minutes and credentials can be claimed only once.

The issued JWT is marked `pos_device`, bound to a restaurant and device record, and checked against the device token version on every request. It is restricted to POS operational APIs and cannot call portal, enrollment, device-administration, or unrelated owner APIs. Revocation changes the token version immediately.

Slot-driven configuration is stored in the device's `slotSettings` JSON:
`intervalMinutes`, `defaultCapacity`, `startTime`, `endTime`,
`allowOverbooking`, and optional `capacityOverrides`. Creating a slot-driven
order requires `slotKey`, `slotStartAt`, and `slotEndAt`; `slotLabel` is
optional. The backend counts non-voided orders for that terminal and slot and
returns `409 Conflict` when capacity is exhausted.

POS-device administration actions must be registered in `POS_DEVICE_ACTIONS`
in `src/index.ts` in the same commit as their routes. Permissions are
reconciled during every backend startup. Endpoint testing should begin only
after the corresponding Coolify deployment reports `finished`.

Enrolled terminals use `GET /api/pos/device/commands` and
`POST /api/pos/device/commands/:id/ack` to process durable remote work. Staff
codes are verified with `POST /api/pos/staff/sign-in`. NFC/badge hashes are
reserved in the data model, but no browser or native NFC reader integration is
currently enabled.

POS order-item writes use `clientRequestId` for idempotent creation and `baseRevision` for optimistic concurrency. A stale update returns HTTP `409` with the current server revision/state so the terminal can preserve the local operation for resolution rather than silently applying last-write-wins.

## Owner Assistant

The web and admin mobile Assistant widgets use `POST /api/assistant/chat`.

- The DeepSeek API key stays in the backend environment as `DEEPSEEK_API_KEY`.
- `DEEPSEEK_MODEL` is optional and defaults to `deepseek-v4-flash`.
- Read-only tools can check restaurant status, booking availability, order availability, and menu items.
- Write tools can update menu items and create customer orders only after explicit owner confirmation in the chat.
- Order-settings tools can toggle ASAP orders, pickup orders, scheduled pickup, and delivery fee settings only after explicit owner confirmation.
- Created orders use the existing `/api/public/orders` path with source `admin_app`, so standard order validation, receiver alerts, printing, and status flows still apply.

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

For delivery orders, the voice agent should call `lookup_customer` after confirming the caller's phone number and before asking for the delivery address. If `data.defaultDeliveryAddress` is present, the agent should confirm that saved address with the caller and reuse it when approved.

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
