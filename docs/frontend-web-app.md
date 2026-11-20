# Frontend Web App

The main web app lives in `web/frontend/`.

## Core Libraries

- React 19
- Vite
- TypeScript
- React Router
- TanStack Query
- Zustand
- React Hook Form
- Zod
- Tailwind CSS
- Framer Motion
- Lucide icons

## Route Map

| Route | Page | Purpose |
| --- | --- | --- |
| `/login` | `LoginPage.tsx` | Login/register |
| `/onboarding` | `OnboardingPage.tsx` | First restaurant setup |
| `/dashboard` | `DashboardPage.tsx` | Overview, KPIs, today timeline |
| `/floor-plan` | `FloorPlanPage.tsx` | Areas, tables, floor plan editing |
| `/bookings` | `BookingsPage.tsx` | Booking list, timeline, calendar |
| `/bookings/:id` | `BookingDetailPage.tsx` | Single booking detail |
| `/opening-hours` | `OpeningHoursPage.tsx` | Booking/order/delivery schedule |
| `/customers` | `CustomersPage.tsx` | CRM/customer history |
| `/collections` | `CollectionsPage.tsx` | Customer collection/delivery orders |
| `/pos` | `POSPage.tsx` | POS terminal and menu management |
| `/terminal.html` | `TerminalApp.tsx` | POS-only installable/PWA entry without portal navigation |
| `/kitchen` | `KitchenPage.tsx` | Kitchen workflow |
| `/custom-fields` | `CustomFieldsPage.tsx` | Booking custom fields |
| `/settings` | `SettingsPage.tsx` | Restaurant identity, delivery, features, appearance, API keys |
| `/she-answers` | `SheAnswersPage.tsx` | Voice agent setup and diagnostics |
| `/platform-admin` | `PlatformAdminPage.tsx` | Platform-only admin tools |
| `/:slug` | `PublicBookingPage.tsx` | Public customer page |
| `/:slug/orders/:id` | `PublicBookingPage.tsx` | Public order status page |

`terminal.html` is a separate Vite entry point intended for standalone POS channels. It shares the existing POS components, offline data, and backend APIs, but does not bundle the dashboard layout or expose portal navigation. A fresh terminal displays a one-time enrollment code instead of the owner login form. The owner approves that code from Ordevo Network, after which the terminal stores a restricted device token.

The POS offline database is IndexedDB/Dexie today (SQLite will be used by packaged native shells). Queued POS item creates carry a stable client request id so retries cannot duplicate an item. Updates carry a server revision; a `409` is retained as a local sync conflict instead of overwriting newer server state or deleting the local sale.

The Expo Android/iOS/iPadOS shell lives in `apps/pos-expo`. It loads the same `terminal.html` entry, supplies a stable native device identity during enrollment, and mirrors the device-scoped credentials into the operating system SecureStore. Expo EAS profiles provide development, preview, staging, and production channels. Native printer, NFC, and SQLite commands extend the same shell bridge; they are not separate POS implementations.

During terminal enrollment the operator chooses touchscreen or mouse input. The preference is persisted per browser/native installation. Touchscreen mode exposes actions without hover, uses larger destructive-action targets, disables tap highlighting, and keeps ticket-row geometry stable while selection changes.

Operational POS writes are local-first through Dexie and the persistent sync queue. Background refresh reconciliation must preserve queued local item edits, deletes, payments, and order status changes until the server acknowledges them. Rapid edits to the same order item are coalesced against one base revision, and rapid product taps append atomically so background synchronization cannot cause ticket lines to blink or revert.

## Data Access Pattern

- API helpers live in `web/frontend/src/lib/strapi.ts`.
- Query/mutation hooks live in `web/frontend/src/lib/queries/`.
- Auth token is stored by `web/frontend/src/utils/storage.ts`.
- `AuthContext` verifies token and syncs restaurant state.
- `useAppStore` stores selected restaurant id, feature flags, language, onboarding state.
- `AssistantWidget` is mounted in `DashboardLayout` as a bottom-right owner chat widget.

Prefer existing query hooks over direct `fetch` in components. Direct `fetch` is acceptable for public endpoints where the code already follows that pattern.

## Public Customer Page

The public page supports:

- Reservations.
- Pickup/collection orders.
- Delivery orders.
- ASAP orders when `restaurant.acceptAsapOrders` is true.
- Scheduled orders when `bookingPageConfig.allowScheduledCollectionOrders` is true.
- Flat delivery fee through `restaurant.deliveryFlatFee`.
- Per-km delivery fee through `restaurant.deliveryChargePerKm`.

Delivery behavior:

- If `deliveryFlatFee > 0`, no GPS is required and that amount is used.
- If `deliveryFlatFee` is 0 and `deliveryChargePerKm > 0`, customer GPS/map pin is required.
- If both are 0, delivery has no added fee.

## UI Rules

- Use existing components in `src/components/ui`.
- Use Lucide icons when an icon exists.
- Keep admin screens dense, clear, and task-oriented.
- Avoid nested cards and marketing-style hero layouts inside operational tools.
- Text must fit on mobile and desktop.
- Prefer established local patterns over new abstractions.
