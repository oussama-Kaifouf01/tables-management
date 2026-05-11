import { strapiGet } from '@/lib/strapi'
import { db } from './database'
import type { Area } from '@/lib/types/area'
import type { Table } from '@/lib/types/table'
import type { OpeningHour } from '@/lib/types/openingHour'
import type { CustomField } from '@/lib/types/customField'
import type { Booking } from '@/lib/types/booking'
import type { CustomerOrder } from '@/lib/types/customerOrder'
import type { MenuCategory, MenuItem, BookingPreOrderItem, POSOrder } from '@/lib/types/pos'
import { normalizeMenuItems } from '@/lib/utils/pos'
import { format, subDays, addDays } from 'date-fns'

const BOOKING_POPULATE = {
  guest: true,
  bookingTables: { populate: { table: true, areaSnapshot: true } },
  bookingCustomFields: { populate: { customField: true } },
  openingHour: true,
}

/** Fetch a single booking + its pre-order items from the server and upsert into Dexie. */
export async function syncSingleBooking(documentId: string): Promise<void> {
  const resp = await strapiGet<Booking>(`/api/bookings/${documentId}`, {
    populate: BOOKING_POPULATE,
  })
  const booking = (resp as any).data ?? resp
  if (booking?.documentId) await db.bookings.put(booking)

  // Also sync pre-order items for this booking so CollectionsPage shows correct data immediately
  const poResp = await strapiGet<BookingPreOrderItem[]>('/api/booking-pre-order-items', {
    filters: { booking: { documentId: { $eq: documentId } } },
    populate: { menuItem: { populate: { category: true, variants: true } }, variant: true },
    pagination: { pageSize: 200 },
  })
  const items = ((poResp as any).data ?? poResp) as any[]
  if (items.length > 0) {
    const withKey = items.map((i) => ({ ...i, bookingDocumentId: documentId }))
    await db.preOrderItems.bulkPut(withKey)
  }
}

/** Fetch a single customer order + its pre-order items from the server and upsert into Dexie. */
export async function syncSingleCustomerOrder(documentId: string): Promise<void> {
  const resp = await strapiGet<CustomerOrder>(`/api/customer-orders/${documentId}`, {
    populate: {
      guest: true,
      openingHour: true,
      preOrderItems: { populate: { menuItem: { populate: { category: true, variants: true } }, variant: true } },
    },
  })
  const order = (resp as any).data ?? resp
  if (order?.documentId) await db.customerOrders.put(order)

  const poResp = await strapiGet<BookingPreOrderItem[]>('/api/booking-pre-order-items', {
    filters: { customerOrder: { documentId: { $eq: documentId } } },
    populate: { menuItem: { populate: { category: true, variants: true } }, variant: true },
    pagination: { pageSize: 200 },
  })
  const items = ((poResp as any).data ?? poResp) as any[]
  if (items.length > 0) {
    const withKey = items.map((i) => ({ ...i, orderDocumentId: documentId }))
    await db.preOrderItems.bulkPut(withKey)
  }
}

/** Fetch all bookings for a specific date from the server and upsert into Dexie. */
export async function syncBookingsForDate(restaurantId: string, date: string): Promise<void> {
  const resp = await strapiGet<Booking[]>('/api/bookings', {
    filters: {
      restaurant: { documentId: { $eq: restaurantId } },
      date: { $eq: date },
    },
    populate: BOOKING_POPULATE,
    pagination: { pageSize: 200 },
    sort: ['dateTime:asc'],
  })
  const serverBookings = (resp as any).data ?? resp
  await db.bookings.bulkPut(serverBookings)
}

/** Fetch all customer orders for a specific date from the server and upsert into Dexie. */
export async function syncCustomerOrdersForDate(restaurantId: string, date: string): Promise<void> {
  const resp = await strapiGet<CustomerOrder[]>('/api/customer-orders', {
    filters: {
      restaurant: { documentId: { $eq: restaurantId } },
      date: { $eq: date },
    },
    populate: {
      guest: true,
      openingHour: true,
      preOrderItems: { populate: { menuItem: { populate: { category: true, variants: true } }, variant: true } },
    },
    pagination: { pageSize: 200 },
    sort: ['dateTime:asc'],
  })
  const serverOrders = (resp as any).data ?? resp
  await db.customerOrders.bulkPut(serverOrders)
}

/**
 * Fetches all critical app data from the backend and writes it into Dexie.
 * Called on first login and on every reconnect.
 * `setProgress(0–100, label)` updates the loading bar.
 */
export async function runInitialSync(
  restaurantId: string,
  setProgress: (p: number, label: string) => void,
): Promise<void> {
  // ── Step 1: Areas ────────────────────────────────────────────────────── 0→20%
  setProgress(0, 'Syncing areas…')
  const areasResp = await strapiGet<Area[]>('/api/areas', {
    filters: { restaurant: { documentId: { $eq: restaurantId } } },
    populate: {
      tables: { filters: { deleted: { $eq: false } }, populate: '*' },
      tableCombinations: { populate: { tables: true } },
    },
    pagination: { pageSize: 100 },
    sort: ['name:asc'],
  })
  await db.areas.bulkPut((areasResp as any).data ?? areasResp)
  setProgress(20, 'Syncing tables…')

  // ── Step 2: Tables ──────────────────────────────────────────────────── 20→40%
  const tablesResp = await strapiGet<Table[]>('/api/tables', {
    filters: {
      deleted: { $eq: false },
      area: { restaurant: { documentId: { $eq: restaurantId } } },
    },
    populate: { area: true, tableCombinations: { populate: { tables: true } } },
    pagination: { pageSize: 200 },
    sort: ['name:asc'],
  })
  await db.floorTables.bulkPut((tablesResp as any).data ?? tablesResp)
  setProgress(40, 'Syncing opening hours…')

  // ── Step 3: Opening hours ───────────────────────────────────────────── 40→60%
  const ohResp = await strapiGet<OpeningHour[]>('/api/opening-hours', {
    filters: { restaurant: { documentId: { $eq: restaurantId } } },
    populate: { areas: true },
    pagination: { pageSize: 100 },
    sort: ['day:asc', 'open:asc'],
  })
  await db.openingHours.bulkPut((ohResp as any).data ?? ohResp)
  setProgress(60, 'Syncing custom fields…')

  // ── Step 4: Custom fields ───────────────────────────────────────────── 60→70%
  const cfResp = await strapiGet<CustomField[]>('/api/custom-fields', {
    filters: { restaurant: { documentId: { $eq: restaurantId } } },
    populate: { choiceOptions: true, openingHours: true },
    pagination: { pageSize: 100 },
    sort: ['sortIndex:asc'],
  })
  await db.customFields.bulkPut((cfResp as any).data ?? cfResp)
  setProgress(70, 'Syncing bookings…')

  // ── Step 5: Menu categories ─────────────────────────────────────────── 70→80%
  setProgress(70, 'Syncing menu…')
  const catResp = await strapiGet<MenuCategory[]>('/api/menu-categories', {
    filters: { restaurant: { documentId: { $eq: restaurantId } } },
    sort: ['sortOrder:asc', 'name:asc'],
    pagination: { pageSize: 200 },
  })
  await db.menuCategories.clear()
  await db.menuCategories.bulkPut((catResp as any).data ?? catResp)

  // ── Step 6: Menu items ──────────────────────────────────────────────── 80→90%
  setProgress(80, 'Syncing menu items…')
  const itemsResp = await strapiGet<MenuItem[]>('/api/menu-items', {
    filters: { restaurant: { documentId: { $eq: restaurantId } }, deleted: { $ne: true } },
    populate: { category: true, variants: true, modifiers: true },
    sort: ['sortOrder:asc', 'name:asc'],
    pagination: { pageSize: 500 },
  })
  await db.menuItems.clear()
  await db.menuItems.bulkPut(normalizeMenuItems((itemsResp as any).data ?? itemsResp))
  setProgress(90, 'Syncing bookings…')

  // ── Step 7: Bookings ±30/+60 days ──────────────────────────────────── 90→97%
  const dateFrom = format(subDays(new Date(), 30), 'yyyy-MM-dd')
  const dateTo   = format(addDays(new Date(), 60), 'yyyy-MM-dd')
  const bookingsResp = await strapiGet<Booking[]>('/api/bookings', {
    filters: {
      restaurant: { documentId: { $eq: restaurantId } },
      date: { $gte: dateFrom, $lte: dateTo },
    },
    populate: {
      guest: true,
      bookingTables: { populate: { table: true, areaSnapshot: true } },
      bookingCustomFields: { populate: { customField: true } },
      openingHour: true,
    },
    pagination: { pageSize: 500 },
    sort: ['dateTime:asc'],
  })
  const serverBookings = (bookingsResp as any).data ?? bookingsResp
  // Preserve temp bookings (created offline, not yet synced) across re-sync
  const tempBookings = await db.bookings.filter((b) => (b.documentId ?? '').startsWith('temp-')).toArray()
  // bulkPut merges by primary key — server records overwrite existing, temps stay untouched
  await db.bookings.bulkPut([...serverBookings, ...tempBookings])
  const customerOrdersResp = await strapiGet<CustomerOrder[]>('/api/customer-orders', {
    filters: {
      restaurant: { documentId: { $eq: restaurantId } },
      date: { $gte: dateFrom, $lte: dateTo },
    },
    populate: {
      guest: true,
      openingHour: true,
      preOrderItems: { populate: { menuItem: { populate: { category: true, variants: true } }, variant: true } },
    },
    pagination: { pageSize: 500 },
    sort: ['dateTime:asc'],
  })
  const serverCustomerOrders = (customerOrdersResp as any).data ?? customerOrdersResp
  await db.customerOrders.bulkPut(serverCustomerOrders)
  setProgress(97, 'Syncing pre-orders…')

  // ── Step 8: Pre-order items for the same booking window ────────────── 97→100%
  const preOrderResp = await strapiGet<BookingPreOrderItem[]>('/api/booking-pre-order-items', {
    filters: {
      booking: {
        restaurant: { documentId: { $eq: restaurantId } },
        date: { $gte: dateFrom, $lte: dateTo },
      },
    },
    populate: { booking: true, menuItem: { populate: { category: true, variants: true, modifiers: true } }, variant: true },
    pagination: { pageSize: 2000 },
  })
  const orderPreOrderResp = await strapiGet<BookingPreOrderItem[]>('/api/booking-pre-order-items', {
    filters: {
      customerOrder: {
        restaurant: { documentId: { $eq: restaurantId } },
        date: { $gte: dateFrom, $lte: dateTo },
      },
    },
    populate: { customerOrder: true, menuItem: { populate: { category: true, variants: true, modifiers: true } }, variant: true },
    pagination: { pageSize: 2000 },
  })
  const preOrderItems = [
    ...(((preOrderResp as any).data ?? preOrderResp) as any[]),
    ...(((orderPreOrderResp as any).data ?? orderPreOrderResp) as any[]),
  ]
  const serverPreOrderItems = preOrderItems.map((item) => ({
    ...item,
    bookingDocumentId: item.booking?.documentId ?? '',
    orderDocumentId: item.customerOrder?.documentId ?? '',
  }))
  // Delete only server-known records; temp records (created offline, not yet synced) are preserved
  const nonTempPreOrderKeys = await db.preOrderItems
    .filter((i) => !(i.documentId ?? '').startsWith('temp-'))
    .primaryKeys()
  await db.preOrderItems.bulkDelete(nonTempPreOrderKeys as string[])
  await db.preOrderItems.bulkPut(serverPreOrderItems)
  setProgress(99, 'Syncing POS orders…')

  // ── Step 9: POS Orders (yesterday + today) ─────────────────────── 99→100%
  const posFrom = format(subDays(new Date(), 1), 'yyyy-MM-dd')
  const posTo   = format(new Date(), 'yyyy-MM-dd')
  const posOrdersResp = await strapiGet<POSOrder[]>('/api/pos/orders', {
    filters: {
      restaurant: { documentId: { $eq: restaurantId } },
      openedAt: {
        $gte: new Date(`${posFrom}T00:00:00.000`).toISOString(),
        $lte: new Date(`${posTo}T23:59:59.999`).toISOString(),
      },
    },
    populate: {
      table: true,
      orderItems: { populate: { menuItem: true, variant: true } },
      payments: true,
      booking: true,
    },
    sort: ['openedAt:desc'],
    pagination: { pageSize: 200 },
  })
  const serverPosOrders = ((posOrdersResp as any).data ?? posOrdersResp) as POSOrder[]
  // Preserve temp orders (not in server window) and temp items/payments inside real orders
  const tempPosOrders = await db.posOrders.filter((o) => (o.documentId ?? '').startsWith('temp-')).toArray()
  const serverDocIds = serverPosOrders.map((o) => o.documentId)
  const existingOrders = await db.posOrders.where('documentId').anyOf(serverDocIds).toArray()
  const existingByDocId = new Map(existingOrders.map((o) => [o.documentId, o]))
  const mappedPosOrders = serverPosOrders.map((o) => {
    const existing = existingByDocId.get(o.documentId)
    const tempItems    = existing?.orderItems?.filter((i) => i.documentId.startsWith('temp-')) ?? []
    const tempPayments = existing?.payments?.filter((p) => p.documentId.startsWith('temp-')) ?? []
    return {
      ...o,
      tableDocId: o.table?.documentId ?? '',
      orderItems: [...(o.orderItems ?? []), ...tempItems],
      payments:   [...(o.payments   ?? []), ...tempPayments],
    }
  })
  await db.posOrders.bulkPut([...mappedPosOrders, ...tempPosOrders])
  setProgress(100, 'Ready')
}
