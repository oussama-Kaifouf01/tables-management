# TablesManagement — Project Context

Restaurant table management and booking system. Full-stack: React 19 frontend + Strapi 5 backend.

**Multi-tenant**: Each user account owns exactly one restaurant. All data (areas, tables, bookings, opening hours, custom fields, customers) is scoped to the logged-in user's restaurant. After registration, users must complete onboarding before accessing the app.

---

## Project Structure

```
TablesManagement/
├── CLAUDE.md
├── .gitignore
├── backend/              # Strapi 5 CMS & REST API
│   ├── src/
│   │   ├── api/         # 14 content types (auto-generated CRUD)
│   │   ├── components/  # 3 reusable Strapi components
│   │   └── index.ts     # Bootstrap: auto-assigns public/auth permissions
│   ├── config/
│   │   ├── database.ts  # SQLite (default), MySQL, PostgreSQL support
│   │   ├── admin.ts
│   │   ├── server.ts
│   │   └── api.ts
│   ├── database/migrations/
│   ├── .env.example
│   └── package.json
└── frontend/            # React 19 + Vite 7 SPA
    ├── src/
    │   ├── components/  # 36 TSX components
    │   ├── pages/       # 10 page components
    │   ├── lib/
    │   │   ├── queries/ # React Query hooks (35+ with mutations)
    │   │   ├── store/   # Zustand stores
    │   │   ├── types/   # TypeScript interfaces
    │   │   └── utils/   # API client, date utils, booking utils, storage
    │   ├── hooks/       # 4 custom hooks
    │   ├── contexts/    # AuthContext
    │   └── services/    # api.service.ts, auth.service.ts
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── tsconfig.json
    └── package.json
```

---

## Technology Stack

### Frontend
| Tool | Version | Purpose |
|------|---------|---------|
| React | 19.2.0 | UI framework |
| Vite | 7.2.4 | Build tool, dev server |
| TypeScript | ~5.9.3 | Type safety |
| React Router DOM | 7.11.0 | Client-side routing |
| TanStack React Query | 5.90.21 | Server state, caching, mutations |
| Zustand | 5.0.11 | Client-side UI state |
| Tailwind CSS | 4.1.18 | Styling |
| React Hook Form | 7.71.2 | Form state management |
| Zod | 4.3.6 | Schema validation |
| Framer Motion | 12.34.3 | Animations |
| dnd-kit | latest | Drag and drop (floor plan) |
| date-fns | 4.1.0 | Date utilities |
| Recharts | 3.7.0 | Charts (dashboard occupancy) |
| Radix UI | various | Accessible UI primitives |
| Lucide React | latest | Icons |
| Sonner | 2.0.7 | Toast notifications |

### Backend
| Tool | Version | Purpose |
|------|---------|---------|
| Strapi | 5.33.1 | Headless CMS, REST API, admin UI |
| better-sqlite3 | default | Database (SQLite) |
| Knex.js | via Strapi | Query builder / ORM |
| JWT | via Strapi | Authentication |
| Node.js | 20–24.x | Runtime |

---

## Pages & Routes

| Route | Page | Description |
|-------|------|-------------|
| `/login` | LoginPage.tsx | Authentication |
| `/onboarding` | OnboardingPage.tsx | Initial restaurant setup |
| `/dashboard` | DashboardPage.tsx | Stats, KPIs, today's timeline |
| `/floor-plan` | FloorPlanPage.tsx | Interactive SVG canvas, drag-drop tables |
| `/bookings` | BookingsPage.tsx | List / Timeline / Calendar views |
| `/bookings/:id` | BookingDetailPage.tsx | Single booking detail |
| `/opening-hours` | OpeningHoursPage.tsx | Weekly schedule management |
| `/customers` | CustomersPage.tsx | CRM customer list |
| `/custom-fields` | CustomFieldsPage.tsx | Dynamic field management |
| `/settings` | SettingsPage.tsx | Restaurant settings |

---

## Component Directories

### `components/floor-plan/`
- `FloorPlanCanvas.tsx` — Main SVG canvas (drag-drop, zoom)
- `AreaLayer.tsx` — SVG area rendering
- `DraggableTable.tsx` — dnd-kit drag handler
- `TableShapeRenderer.tsx` — SVG shape for each table
- `FloorPlanToolbar.tsx` — Zoom, snap-to-grid controls
- `TableDetailPanel.tsx` — Table properties editor (right panel)
- `AreaDetailPanel.tsx` — Area properties editor (right panel)

### `components/bookings/`
- `BookingForm.tsx` — Create/edit booking form (React Hook Form + Zod)
- `BookingCard.tsx` — Individual booking card
- `BookingTimeline.tsx` — Horizontal timeline view
- `BookingStatusBadge.tsx` — Status color badge
- `CustomFieldRenderer.tsx` — Renders dynamic custom fields
- `GuestFields.tsx` — Guest name/email/phone inputs

### `components/dashboard/`
- `TodayTimeline.tsx` — Timeline of today's bookings
- `StatsRow.tsx` — KPI cards (total bookings, guests, etc.)
- `OccupancyChart.tsx` — Recharts occupancy visualization

### `components/opening-hours/`
- `OpeningHourForm.tsx` — Opening hour create/edit form
- `WeekGrid.tsx` — Weekly grid display

### `components/layout/`
- `DashboardLayout.tsx` — Main app wrapper (sidebar + topbar)
- `Sidebar.tsx` — Navigation sidebar
- `Topbar.tsx` — Header bar
- `PageHeader.tsx` — Page title + breadcrumbs

### `components/ui/`
Reusable Tailwind primitives: `Button`, `Card`, `Input`, `Select`, `Modal`, `Badge`, `Tooltip`, `Skeleton`, `label`, `alert`, `sidebar`

---

## TypeScript Types (`lib/types/`)

### Booking
```typescript
type BookingStatus = 'request' | 'approved' | 'arrived' | 'seated' | 'left' | 'no_show' | 'canceled' | 'waitlist'
type BookingSource = 'api' | 'email' | 'facebook' | 'google' | 'import' | 'instagram' | 'message' | 'other' | 'phone' | 'walkin' | 'website'

interface Booking {
  id: number
  documentId: string
  bookosId: string
  date: string           // YYYY-MM-DD
  time: string           // HH:MM
  dateTime: string       // ISO datetime
  endDateTime: string
  people: number
  duration: number       // minutes
  status: BookingStatus
  source: BookingSource
  languageCode: string
  comment: string        // guest-visible note
  note: string           // internal staff note
  noteAuthor: string
  referrer: string
  metadata: Record<string, unknown>
  sendNotification: boolean
  seenByRestaurant: boolean
  internalId: string
  activityAt: string
  guest: Guest           // embedded component
  bookingTables: BookingTable[]
  bookingCustomFields: BookingCustomField[]
  openingHour: OpeningHour
  restaurant: Restaurant
  comments: Comment[]
  guestFeedback: GuestFeedback
  createdAt: string
  updatedAt: string
}

interface Guest { name: string; email: string; phone: string; notificationSms: boolean; notificationEmail: boolean }
interface BookingTable { id: number; name: string; seatsMin: number; seatsMax: number; table: Table; areaSnapshot: AreaSnapshot }
interface BookingCustomField { id: number; name: string; label: string; value: unknown; multipleChoiceValueName: string; customField: CustomField }
```

### Table
```typescript
type TableType = 'single' | 'combined'
type TableState = 'available' | 'occupied' | 'reserved' | 'waitlist' | 'not_bookable'

interface Table {
  id: number; documentId: string; bookosId: string
  name: string; seatsMin: number; seatsMax: number
  bookable: boolean; bookableOnline: boolean; bookingPriority: number
  type: TableType; internalNote: string; deleted: boolean
  metadata: { posX: number; posY: number; rotation: number }
  area: Area
  createdAt: string; updatedAt: string
}

interface TableCombination {
  id: number; documentId: string; bookosId: string
  name: string; seatsMin: number; seatsMax: number
  bookable: boolean; bookableOnline: boolean; bookingPriority: number
  internalNote: string; tables: Table[]; area: Area
}
```

### Area
```typescript
interface Area {
  id: number; documentId: string; bookosId: string
  name: string; bookable: boolean; bookableOnline: boolean
  bookingPriority: number; internalNote: string
  tables: Table[]; tableCombinations: TableCombination[]
  createdAt: string; updatedAt: string
}
```

### CustomField
```typescript
type CustomFieldType = 'string' | 'number' | 'checkbox' | 'radio' | 'selector'

interface CustomField {
  id: number; documentId: string; bookosId: string
  name: string; label: string; helptext: string; type: CustomFieldType
  isRequired: boolean; showAsBadge: boolean; badgeColor: string
  defaultOnAllOpeningHours: boolean; activeFlows: string[]; sortIndex: number
  choiceOptions: ChoiceOption[]; openingHours: OpeningHour[]
}
```

### OpeningHour
```typescript
type OpeningHourMode = 'restaurant' | 'takeaway'

interface OpeningHour {
  id: number; documentId: string; bookosId: string
  mode: OpeningHourMode; special: boolean; name: string
  day: number   // 0=Sunday, 1=Monday ... 6=Saturday
  open: string; close: string; openSec: number; closeSec: number
  endDate: string
  maxBookings: number; maxGuests: number
  maxBookingsInterval: number; maxGuestsInterval: number
  note: string; onlyCountOnlineBookings: boolean
  useDurationByPeople: boolean; durationByPeople: DurationByPeople[]
  seatingActive: boolean; seatingInterval: number; seatingDuration: number
  paymentActive: boolean; useWaitlist: boolean; changeLog: unknown
  areas: Area[]
}
```

---

## State Management

### Zustand Stores (`lib/store/`)

**`useAppStore`** — Global app state (persisted to localStorage via Zustand persist)
```typescript
{
  activeDate: Date
  restaurantId: string | null      // documentId of the user's restaurant
  onboardingCompleted: boolean     // persisted — gate for accessing the app
  sidebarCollapsed: boolean
}
// actions: setActiveDate(), setRestaurantId(), setOnboardingCompleted(), toggleSidebar()
// persisted fields: restaurantId, onboardingCompleted, sidebarCollapsed
```

**`useFloorPlanStore`** — Floor plan editor state
```typescript
{
  positions: Record<string, { x, y, rotation }>
  selectedTableId: string | null
  selectedAreaId: string | null
  snapToGrid: boolean; gridSize: number; zoom: number
  mode: 'layout' | 'live'
  dirtyIds: Set<string>    // tables with unsaved position changes
  areaBounds: Record<string, DOMRect>
  timelineDate: Date; timelineHour: number
}
// actions: setPosition(), selectTable(), selectArea(), toggleSnap(),
//          setZoom(), setMode(), markDirty(), clearDirty(),
//          initPositions(), setAreaBounds(), setTimelineDate(), setTimelineHour()
```

---

## React Query Hooks (`lib/queries/`)

### `useAreas.ts`
- `useAreas()` — GET /areas (populate tables, tableCombinations)
- `useCreateArea()`, `useUpdateArea()`, `useDeleteArea()`

### `useBookings.ts`
- `useBookings(filters)` — GET /bookings (fully populated)
- `useBooking(documentId)`, `useTodayBookings()`
- `useCreateBooking()`, `useUpdateBooking()`, `useUpdateBookingStatus()`, `useDeleteBooking()`

### `useCustomFields.ts`
- `useCustomFields()` — GET /custom-fields (populate choiceOptions, openingHours)
- `useCreateCustomField()`, `useUpdateCustomField()`, `useDeleteCustomField()`
- `useCreateChoiceOption()`, `useDeleteChoiceOption()`

### `useOpeningHours.ts`
- `useOpeningHours()` — GET /opening-hours
- `useCreateOpeningHour()`, `useUpdateOpeningHour()`, `useDeleteOpeningHour()`

### `useRestaurants.ts`
- `useRestaurants()` — GET /restaurants
- `useCreateRestaurant()`, `useUpdateRestaurant()`

### `useTables.ts`
- `useTables()` — GET /tables (filters deleted=false, populate area/tableCombinations)
- `useCreateTable()`, `useUpdateTable()`, `useSoftDeleteTable()`
- `useBatchUpdateTablePositions()` — PATCH multiple table positions at once
- `useTableCombinations()`, `useCreateTableCombination()`, `useDeleteTableCombination()`

---

## Backend API

### Base URL
- Development: `http://localhost:1337/api`
- Configured via: `VITE_API_URL` env var on frontend

### Authentication
- POST `/auth/local` — Login → returns JWT
- POST `/auth/local/register` — Register
- GET `/users/me` — Current user (Bearer token)
- POST `/auth/forgot-password`, POST `/auth/reset-password`

### Content Type Endpoints (auto-generated Strapi)
```
GET    /api/{type}              → list
POST   /api/{type}              → create
GET    /api/{type}/{documentId} → single
PUT    /api/{type}/{documentId} → update
DELETE /api/{type}/{documentId} → delete
```

Available types: `restaurants`, `areas`, `tables`, `table-combinations`, `bookings`, `opening-hours`, `customers`, `custom-fields`, `choice-options`, `booking-tables`, `booking-custom-fields`, `comments`, `guest-feedbacks`, `api-keys`

### Permissions (set in `backend/src/index.ts` bootstrap)
- **Authenticated**: Full CRUD on all content types
- **Public**: find + findOne on `restaurant`, `opening-hour`, `area`, `table`, `custom-field`

---

## Database

### Engine
SQLite by default (`backend/.tmp/data.db`). Supports MySQL and PostgreSQL via `config/database.ts`.

### Content Types / Tables

| Content Type | Key Fields | Relations |
|---|---|---|
| **restaurant** | bookosId\*, name, slug, email, phone, languageCode, onboardingCompleted (bool), address (component) | → user (oneToOne), areas, openingHours, customers, customFields, bookings, apiKeys |
| **api-key** | bookosId\*, keyHash, active, deletedAt | → restaurant |
| **area** | bookosId\*, name, bookable, bookableOnline, bookingPriority, internalNote | → restaurant, tables, tableCombinations; ↔ openingHours |
| **table** | bookosId\*, name, seatsMin, seatsMax, bookable, bookableOnline, type (single/combined), internalNote, deleted, metadata (JSON: posX, posY, rotation) | → area; ↔ tableCombinations |
| **table-combination** | bookosId\*, name, seatsMin, seatsMax, bookable, bookableOnline, bookingPriority, internalNote | → area; ↔ tables |
| **opening-hour** | bookosId\*, mode, special, name, day, open, close, openSec, closeSec, endDate, maxBookings, maxGuests, seatingActive, seatingInterval, seatingDuration, paymentActive, useWaitlist, durationByPeople (JSON), changeLog (JSON) | → restaurant; ↔ areas, customFields; ← bookings |
| **customer** | bookosId\*, name, emails (JSON) | → restaurant |
| **custom-field** | bookosId\*, name, label, helptext, type (string/number/checkbox/radio/selector), isRequired, showAsBadge, badgeColor, defaultOnAllOpeningHours, activeFlows (JSON), sortIndex | → restaurant; ↔ openingHours; → choiceOptions |
| **choice-option** | bookosId\*, name | → customField |
| **booking** | bookosId\*, date, time, dateTime, endDateTime, people, duration, status (enum), source (enum), languageCode, comment, note, noteAuthor, referrer, metadata (JSON), sendNotification, seenByRestaurant, internalId, activityAt, guest (component) | → restaurant, openingHour; → bookingTables, bookingCustomFields, comments, guestFeedback |
| **booking-table** | name, seatsMin, seatsMax, areaSnapshot (component) | → booking, table |
| **booking-custom-field** | name, label, value (JSON), multipleChoiceValueName | → booking, customField |
| **comment** | bookosId\*, text, role (restaurant/guest), sendNotification | → booking |
| **guest-feedback** | bookosId\*, type, recommended, atmosphere, food, service, value, message, submitted | → restaurant, customer, booking |

\* = unique

### Reusable Strapi Components
- **booking/guest**: name, email, phone, notificationSms, notificationEmail
- **shared/address**: address1, address2, address3, city, postalCode, countryCode, country
- **shared/area-snapshot**: bookosId, name, internalNote, bookingPriority

---

## Utilities (`lib/utils/`)

| File | Exports |
|------|---------|
| `strapi.ts` | `strapiGet()`, `strapiPost()`, `strapiPut()`, `strapiDelete()` — fetch wrappers with auth headers |
| `booking.ts` | `STATUS_CONFIG` (colors per status), `getStatusActions()` |
| `date.ts` | `formatDate()`, `formatTime()`, `getTimeSlots()`, `getDurationProgress()` |
| `storage.ts` | LocalStorage helpers for JWT token and user data |

---

## Custom Hooks (`hooks/`)

| Hook | Purpose |
|------|---------|
| `useAuth()` | Re-export from AuthContext (login, logout, user, token) |
| `useDebounce<T>(value, delay?)` | Debounce a value (default 300ms) |
| `useIsMobile()` | Responsive breakpoint detection |
| `useFloorPlanDrag()` | dnd-kit integration for floor plan canvas |

---

## Authentication & Multi-Tenancy Flow

1. User registers/logs in → JWT stored via `storage.ts`
2. `AuthContext` validates token → `getCurrentUser()` → fetches user's restaurant via `GET /api/restaurants?filters[user][id][$eq]={userId}`
3. `useAppStore.setRestaurantId(restaurant.documentId)` + `setOnboardingCompleted(restaurant.onboardingCompleted)` — both persisted to localStorage
4. `ProtectedRoute` enforces: if `!onboardingCompleted` → redirect to `/onboarding`; if `onboardingCompleted && on /onboarding` → redirect to `/dashboard`
5. All query hooks read `restaurantId` from `useAppStore` and inject `filters[restaurant][documentId][$eq]={restaurantId}` — queries disabled when `restaurantId` is null
6. All create mutations auto-inject `restaurant: restaurantId` from `useAppStore.getState()`
7. On logout: `restaurantId` and `onboardingCompleted` cleared from store + localStorage

### Onboarding Steps (3 steps, resumable)
- **Step 1**: Restaurant info (name, email, phone, city, country) — creates restaurant linked to `user: userId`, saves `documentId` to store
- **Step 2**: Opening hours — weekly grid (Mon-Sun), toggle open/closed + time pickers; "Skip" goes to step 3 without saving
- **Step 3**: Dining area + tables — create area with tables; on finish OR skip: `PUT /api/restaurants/{docId} { onboardingCompleted: true }`, store set, navigate to `/dashboard`

**Resume logic**: if `restaurantId` already in store on mount → skip to step 2 (restaurant already created)

---

## Environment Variables

### Frontend (`frontend/.env`)
```
VITE_API_URL=http://localhost:1337/api
```

### Backend (`backend/.env`)
```
HOST=0.0.0.0
PORT=1337
APP_KEYS=<comma-separated keys>
API_TOKEN_SALT=<salt>
ADMIN_JWT_SECRET=<secret>
TRANSFER_TOKEN_SALT=<salt>
JWT_SECRET=<secret>
ENCRYPTION_KEY=<key>
```

---

## Key Features

1. **Floor Plan Editor** — SVG canvas with dnd-kit drag-drop, zoom, snap-to-grid, area grouping, live/layout mode toggle
2. **Booking Workflow** — Status machine: `request → approved → arrived → seated → left` (also: `no_show`, `canceled`, `waitlist`)
3. **Dynamic Custom Fields** — Per-opening-hour form fields (string, number, checkbox, radio, selector) with choice options
4. **Timeline Views** — Day timeline, booking timeline, calendar view on BookingsPage
5. **Opening Hours** — Weekly recurring + special date overrides, max capacities, seating intervals
6. **Table Combinations** — Group multiple tables for larger parties
7. **Guest Feedback** — Post-visit ratings: atmosphere, food, service, value, recommended
8. **Multi-view Bookings** — List, timeline, and calendar views
9. **Dashboard** — KPI stats row + occupancy chart + today's booking timeline
10. **Onboarding** — Guided setup for new restaurants

---

## Development

```bash
# Backend (Strapi)
cd backend && npm run develop   # http://localhost:1337
# Admin UI: http://localhost:1337/admin

# Frontend (Vite)
cd frontend && npm run dev      # http://localhost:5173
```
