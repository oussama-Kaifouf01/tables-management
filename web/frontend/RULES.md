# Data Flow Architecture: Pragmatic Guidelines

> **Philosophy:** These rules balance architectural clarity with pragmatic development. They prevent common mistakes while avoiding over-engineering for a React 19 + Strapi 5 + Zustand + React Query stack.

---

## 1. The Two Data Flow Tracks

Your app has two distinct tracks depending on whether a feature needs offline support.

### Track A — Online (most entities: areas, tables, opening hours, custom fields, customers)

```
Component (captures intent)
    ↓
React Query mutation (useMutation)
    ↓
strapiPost / strapiPut / strapiDelete
    ↓
onSuccess: queryClient.invalidateQueries(...)
    ↓
React Query refetches → UI re-renders
```

### Track B — Offline-capable (bookings)

```
Component (captures intent)
    ↓
useBookingActions hook
    ↓
db.bookings.put/update/delete  ──→  useLiveQuery re-renders immediately
    ↓
queueManager.enqueue()
    ↓
eventBus.emit('booking:queued')
    ↓
syncService.processQueue()  (runs immediately if online, deferred if offline)
    ↓
strapiPost / strapiPut / strapiDelete
    ↓
queryClient.invalidateQueries(['bookings'])
```

**Rule:** Never mix tracks. Don't directly call `strapiPost` for a booking while also writing to Dexie — use `useBookingActions`. Don't route a non-booking entity through the queue when React Query mutation is sufficient.

---

## 2. State Management: Two Orthogonal Systems

| System | Purpose | Examples |
|--------|---------|---------|
| **React Query** | Server state — fetched, cached, synchronized | `useBookings()`, `useTables()`, `useAreas()` |
| **Zustand** | Client UI state — local, persisted where needed | `useAppStore`, `useFloorPlanStore`, `useNetworkStore` |

**Rules:**
- ✅ Server data lives in React Query. Never duplicate it into a Zustand store.
- ✅ UI-only state (selected item, sidebar open, zoom level) lives in Zustand.
- ✅ Booking *pending sync* state (`pendingIds`) lives in Zustand (`useBookingStore`) because it's a UI concern, not server data.
- ❌ Never fetch from the API inside a Zustand store action.
- ❌ Never store `queryClient` in a Zustand store.

---

## 3. The View Layer (Components & Hooks)

### Rule 3.1: Data Access Patterns

**Reading data:**
- ✅ Read server state via React Query hooks: `useBookings(filters)`, `useTables()`, `useAreas()`
- ✅ Read offline-capable data via `useLiveQuery` (inside the dedicated query hook, not directly in components)
- ✅ Read UI state via Zustand selector: `useFloorPlanStore((s) => s.zoom)`
- ❌ Never call `strapiGet` directly in a component or generic hook
- ❌ Never import `db` (Dexie) directly in a component — use the query hook layer

**Writing data (mutations):**
- ✅ Online entities: call the React Query mutation hook (`useCreateBooking`, `useUpdateTable`, etc.)
- ✅ Offline-capable entities: call `useBookingActions` which handles Dexie + queue
- ❌ Never call `strapiPost/Put/Delete` directly in a component
- ❌ Never call `db.bookings.put()` directly in a component

```typescript
// ✅ GOOD: Mutation via React Query hook
function TableForm() {
  const { mutate: createTable } = useCreateTable()
  const handleSubmit = (data) => createTable(data)
}

// ✅ GOOD: Offline-capable mutation via action hook
function BookingForm() {
  const { create } = useBookingActions()
  const handleSubmit = (data) => create(data)
}

// ❌ BAD: Direct API call in component
function TableForm() {
  const handleSubmit = async (data) => {
    await strapiPost('/api/tables', { data }) // bypasses React Query cache
  }
}

// ❌ BAD: Direct Dexie write in component
function BookingForm() {
  const handleSubmit = async (data) => {
    await db.bookings.put(booking) // bypasses the queue
  }
}
```

### Rule 3.2: No Business Logic in Components

**What belongs in components:**
- ✅ Presentation logic (rendering, styling, conditional display)
- ✅ Local transient state (`useState` for form inputs, modal open/close, tab selection)
- ✅ Transient display filtering/sorting (not persisted, not shared)
- ✅ Calling mutation hooks and action hooks

**What must NOT be in components:**
- ❌ Constructing API payloads with business rules (move to mutation hook or utility)
- ❌ Date/time calculations beyond formatting (use `lib/utils/date.ts`)
- ❌ Availability logic (use `lib/utils/availability.ts`)
- ❌ Booking status transition rules (use `lib/utils/booking.ts`)

```typescript
// ✅ GOOD: Transient filter in component
function BookingList({ bookings }) {
  const [search, setSearch] = useState('')
  const visible = bookings.filter(b =>
    b.guest?.name?.toLowerCase().includes(search.toLowerCase())
  )
  return <div>{/* render visible */}</div>
}

// ✅ GOOD: Pure utility for display logic
function BookingCard({ booking }) {
  const { color, label } = STATUS_CONFIG[booking.status] // from lib/utils/booking.ts
  return <Badge style={{ background: color }}>{label}</Badge>
}
```

### Rule 3.3: Custom Hooks

- ✅ Action hooks (e.g., `useBookingActions`) encapsulate the write path for offline-capable entities. They accept intent, write to Dexie, enqueue, and trigger sync.
- ✅ Query hooks (e.g., `useBookings`, `useTables`) are the only place that imports `strapiGet` or `useLiveQuery`.
- ✅ Hooks may read from Zustand stores and `useQueryClient` internally.
- ❌ Hooks must not emit `eventBus` events directly unless they are action hooks completing the offline write flow (like `useBookingActions`).

---

## 4. React Query Hooks (`lib/queries/`)

### Rule 4.1: Query Hook Structure

Every entity gets a dedicated file in `lib/queries/`. Each file owns:
- One `useXxx()` read hook (calls `strapiGet`, has a stable `queryKey`)
- One or more `useCreateXxx`, `useUpdateXxx`, `useDeleteXxx` mutation hooks

```typescript
// ✅ GOOD: Standard query hook pattern
export function useTables() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['tables', restaurantId],
    queryFn: () => strapiGet('/api/tables', { filters: { ... } }),
    enabled: !!restaurantId,
  })
}

export function useCreateTable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data) => strapiPost('/api/tables', { data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tables'] })
    },
  })
}
```

### Rule 4.2: Query Keys

- ✅ Always include `restaurantId` in the query key for tenant-scoped data
- ✅ For detail queries, include the `documentId`
- ✅ Be consistent: `['bookings']`, `['tables', restaurantId]`, `['booking', documentId]`
- ❌ Never use a query key without the scope (would cache across tenants)

### Rule 4.3: Optimistic Updates in React Query

For fast UI feedback on standard online mutations, use React Query's `onMutate` / `onError` / `onSettled` pattern. This applies to non-booking entities where the full offline queue is not needed.

```typescript
// ✅ GOOD: Optimistic update for table status
export function useUpdateTable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, data }) => strapiPut(`/api/tables/${documentId}`, { data }),
    onMutate: async ({ documentId, data }) => {
      await queryClient.cancelQueries({ queryKey: ['tables'] })
      const previous = queryClient.getQueryData(['tables'])
      queryClient.setQueryData(['tables'], (old) => /* patch old data */)
      return { previous }
    },
    onError: (err, vars, context) => {
      queryClient.setQueryData(['tables'], context.previous)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tables'] })
    },
  })
}
```

---

## 5. Offline Infrastructure

### Rule 5.1: Dexie (IndexedDB)

`lib/db/database.ts` is the single source of truth for all local data. Rules:
- ✅ Only `lib/db/`, `lib/sync/`, `lib/queries/` (via `useLiveQuery`), and `lib/hooks/useBookingActions.ts` may import `db`
- ✅ Schema changes require a new Dexie version in `AppDatabase`
- ❌ Components must never import `db` directly
- ❌ Never add a new Dexie table for a feature that works fine with React Query alone

### Rule 5.2: QueueManager

`lib/sync/QueueManager.ts` is the exclusive path for persisting offline mutations to IndexedDB.

- ✅ All offline write intents go through `queueManager.enqueue()`
- ✅ Operations are serialized by `createdAt` and replayed in order
- ✅ `tempId` is used to track POST identity through the sync lifecycle
- ❌ Never add per-feature queue tables — the shared `syncQueue` handles all entities

```typescript
// ✅ GOOD: Enqueue an offline operation
await queueManager.enqueue({
  method: 'POST',
  path: '/api/bookings',
  body: { data: { ...bookingData, restaurant: restaurantId } },
  tempId, // allows eventBus to notify when the real documentId is known
})

// ❌ BAD: Feature-specific queue persistence
await db.pendingTableUpdates.add(op) // do not create this
```

### Rule 5.3: SyncService

`lib/sync/SyncService.ts` coordinates queue flush and React Query cache invalidation.

- ✅ Call `syncService.processQueue(queryClient)` after enqueuing when online
- ✅ Call `syncService.processQueue(queryClient)` when the `online` event fires (in `useSyncEngine`)
- ✅ After processing, `SyncService` invalidates the relevant React Query keys
- ❌ SyncService must not contain entity-specific business logic — only flush + invalidate

### Rule 5.4: EventBus

`lib/eventBus/` provides typed pub/sub for sync lifecycle events only.

- ✅ Emit `booking:queued` after enqueuing a POST to signal the pending state
- ✅ Emit `booking:synced` / `booking:sync-failed` from QueueManager after each operation
- ✅ Subscribe in Zustand stores at module level (as `useBookingStore.ts` does) to react to sync results
- ❌ Do not use EventBus as a general component-to-component communication bus
- ❌ Do not use EventBus to replace React Query invalidation
- ❌ Never emit events as a substitute for directly calling a function that is already available

```typescript
// ✅ GOOD: EventBus for sync lifecycle only
eventBus.emit('booking:queued', { tempId })

// ❌ BAD: EventBus for general data passing
eventBus.emit('table:selected', { tableId }) // use Zustand for this
eventBus.emit('area:updated', { area })      // use React Query invalidation for this
```

### Rule 5.5: Initial Sync

`lib/db/initialSync.ts` runs once on login and on every reconnect.

- ✅ Call `runInitialSync(restaurantId, setProgress)` from `useSyncEngine` or the main layout on mount
- ✅ It fetches areas, tables, opening hours, custom fields, and a 90-day booking window into Dexie
- ✅ After initial sync completes, call `queryClient.invalidateQueries()` for affected keys
- ❌ Do not add entity syncs to `runInitialSync` for non-offline-capable entities — let React Query handle them

---

## 6. API Layer (`lib/strapi.ts`)

### Rule 6.1: The Only API Gateway

All HTTP calls to the Strapi backend must go through the helpers in `lib/strapi.ts`.

- ✅ Use `strapiGet`, `strapiPost`, `strapiPut`, `strapiPatch`, `strapiDelete`
- ✅ These automatically attach the JWT `Authorization` header and base URL
- ❌ Never use `fetch` or `axios` directly for Strapi calls
- ❌ Never hardcode `http://localhost:1337` — always use these helpers

```typescript
// ✅ GOOD
const data = await strapiGet('/api/areas', { filters: { restaurant: ... }, populate: '*' })

// ❌ BAD
const res = await fetch(`${import.meta.env.VITE_API_URL}/areas`)
```

### Rule 6.2: Public Endpoints

For public booking endpoints (no auth token), the `strapiGet`/`strapiPost` helpers already omit the header when no token is stored. No special wrapper is needed.

---

## 7. Pure Utilities (`lib/utils/`)

- ✅ Utilities are pure functions: given the same input, always return the same output
- ✅ Availability logic: `lib/utils/availability.ts` (`getSlotsForDate`, `isDateOpen`)
- ✅ Booking display logic: `lib/utils/booking.ts` (`STATUS_CONFIG`, `getStatusActions`)
- ✅ Date formatting: `lib/utils/date.ts` (`formatDate`, `formatTime`, `getTimeSlots`)
- ❌ Utilities must never import `db`, `strapiGet`, `queryClient`, or any Zustand store

---

## 8. Zustand Stores (`lib/store/`)

| Store | Owns |
|-------|------|
| `useAppStore` | `restaurantId`, `onboardingCompleted`, `activeDate`, `sidebarCollapsed` (persisted) |
| `useFloorPlanStore` | Floor plan editor state: positions, selection, zoom, mode, dirty IDs |
| `useNetworkStore` | `isOnline` — single source of truth for connectivity |
| `useBookingStore` | `pendingIds` — Set of booking documentIds currently in the sync queue |
| `useSyncProgressStore` | Sync progress percentage + label for `SyncProgressBar` |
| `useUIStore` | Transient UI flags not tied to a specific feature |

**Rules:**
- ✅ Stores read `restaurantId` from `useAppStore.getState()` when called outside React (e.g., in action hooks)
- ✅ Module-level `eventBus.on(...)` wiring inside a store file is acceptable for sync lifecycle hooks (as in `useBookingStore.ts`)
- ❌ Stores must not call `strapiGet` / `strapiPost` or manage server data
- ❌ Do not create a new store for data that is already managed by React Query

---

## 9. Adding a New Feature — Decision Checklist

**Does the feature write data that must survive going offline?**
- Yes → extend the offline track: write to Dexie, enqueue via `queueManager`, expose via `useLiveQuery` in the query hook, add `runInitialSync` step
- No → use standard React Query mutation + `invalidateQueries`

**Does the feature have UI-only state?**
- Scoped to one component → `useState`
- Shared across components / persisted → add to an appropriate Zustand store (or create a new one if the domain is distinct)

**Does the feature need real-time push?**
- Use the existing Socket.io setup in `lib/socket.ts` — do not add per-feature WebSocket connections

---

## 10. Decision Cheat Sheet

| I need to… | Where does code go? | Pattern |
|------------|---------------------|---------|
| Show/hide a modal | Component `useState` | Local transient state |
| Filter displayed data | Component | Transient calculation |
| Read server data (tables, areas, etc.) | `lib/queries/useXxx.ts` via `useQuery` | React Query |
| Read bookings (online + offline) | `lib/queries/useBookings.ts` via `useLiveQuery` | Dexie + React Query |
| Create/update/delete an online entity | `lib/queries/useXxx.ts` via `useMutation` | React Query mutation |
| Create/update/delete a booking | `lib/hooks/useBookingActions.ts` | Dexie + QueueManager |
| Format a date or status badge | `lib/utils/date.ts`, `lib/utils/booking.ts` | Pure function |
| Store active date / restaurant ID | `useAppStore` | Zustand (persisted) |
| Track floor plan zoom / selection | `useFloorPlanStore` | Zustand |
| Track connectivity | `useNetworkStore` | Zustand |
| Know if a booking is pending sync | `useBookingStore.isPending(id)` | Zustand |
| Call the Strapi API | `strapiGet/Post/Put/Patch/Delete` | `lib/strapi.ts` helpers |
| Persist an offline op | `queueManager.enqueue()` | QueueManager |
| Flush the queue | `syncService.processQueue(queryClient)` | SyncService |
| Notify about sync events | `eventBus.emit(...)` | EventBus (sync events only) |
| Seed Dexie on login/reconnect | `runInitialSync(restaurantId, setProgress)` | `lib/db/initialSync.ts` |
| Check if date is open for booking | `isDateOpen(date, openingHours)` | `lib/utils/availability.ts` |

---

## 11. Common Anti-Patterns to Avoid

### ❌ Anti-Pattern 1: Direct Strapi Call in a Component

```typescript
// ❌ BAD
function TableCard({ documentId }) {
  const handleDelete = async () => {
    await strapiDelete(`/api/tables/${documentId}`) // bypasses cache invalidation
  }
}

// ✅ GOOD
function TableCard({ documentId }) {
  const { mutate: deleteTable } = useDeleteTable()
  const handleDelete = () => deleteTable(documentId)
}
```

### ❌ Anti-Pattern 2: Direct Dexie Write for a Booking in a Component

```typescript
// ❌ BAD
function BookingRow({ booking }) {
  const handleCancel = async () => {
    await db.bookings.update(booking.documentId, { status: 'canceled' }) // no queue!
  }
}

// ✅ GOOD
function BookingRow({ booking }) {
  const { updateStatus } = useBookingActions()
  const handleCancel = () => updateStatus(booking.documentId, 'canceled')
}
```

### ❌ Anti-Pattern 3: Server Data in Zustand

```typescript
// ❌ BAD
const useTablesStore = create((set) => ({
  tables: [],
  fetchTables: async () => {
    const data = await strapiGet('/api/tables', ...)
    set({ tables: data })
  }
}))

// ✅ GOOD
export function useTables() {
  return useQuery({ queryKey: ['tables', restaurantId], queryFn: ... })
}
```

### ❌ Anti-Pattern 4: EventBus for UI Communication

```typescript
// ❌ BAD
eventBus.emit('table:selected', { tableId }) // EventBus is for sync lifecycle only

// ✅ GOOD
useFloorPlanStore.getState().selectTable(tableId) // Zustand for UI state
```

### ❌ Anti-Pattern 5: Inconsistent Query Keys

```typescript
// ❌ BAD — invalidation won't work
queryClient.invalidateQueries({ queryKey: ['tables'] })
// ...but the query was defined as:
useQuery({ queryKey: ['all-tables', restaurantId], ... })

// ✅ GOOD — keys match
useQuery({ queryKey: ['tables', restaurantId], ... })
queryClient.invalidateQueries({ queryKey: ['tables'] }) // prefix match works
```

### ❌ Anti-Pattern 6: Feature-Specific Queue Tables

```typescript
// ❌ BAD: Adding a new Dexie table for each offline-capable entity
this.version(3).stores({ pendingTableMoves: 'id, createdAt' })

// ✅ GOOD: Use the shared syncQueue with the entity's REST path
await queueManager.enqueue({
  method: 'PATCH',
  path: `/api/tables/${documentId}`,
  body: { data: { metadata: newPosition } },
})
```

---

## 12. Directory Structure

```
web/frontend/src/
├── components/
│   ├── bookings/        # Booking-specific UI components
│   ├── floor-plan/      # Floor plan editor components
│   ├── dashboard/       # Dashboard widgets
│   ├── layout/          # DashboardLayout, Sidebar, Topbar
│   └── ui/              # Reusable Tailwind primitives
├── pages/               # Route-level page components
├── hooks/               # Custom action hooks (useBookingActions, useSyncEngine)
├── contexts/            # AuthContext only
├── lib/
│   ├── queries/         # React Query hooks — one file per entity
│   ├── store/           # Zustand stores — one file per store
│   ├── db/              # Dexie schema + initialSync
│   ├── sync/            # SyncService + QueueManager
│   ├── eventBus/        # TypedEventBus + AppEvents
│   ├── types/           # TypeScript interfaces
│   ├── utils/           # Pure utility functions
│   └── strapi.ts        # HTTP helpers (the only API gateway)
└── services/            # api.service.ts, auth.service.ts
```

**Key placement rules:**

| I need to create… | Location |
|-------------------|----------|
| Read + mutation hooks for a new entity | `lib/queries/use{Entity}.ts` |
| Offline write action hook | `lib/hooks/use{Entity}Actions.ts` |
| New Zustand store | `lib/store/use{Domain}Store.ts` |
| New TypeScript interfaces | `lib/types/{entity}.ts` |
| Pure utility functions | `lib/utils/{domain}.ts` |
| Page component | `pages/{Name}Page.tsx` |
| Reusable UI primitive | `components/ui/{Name}.tsx` |
| Feature-specific component | `components/{feature}/{Name}.tsx` |

---

*Stack: React 19 · Vite 7 · TanStack Query v5 · Zustand 5 · Dexie 4 · Strapi 5 · TypeScript*
