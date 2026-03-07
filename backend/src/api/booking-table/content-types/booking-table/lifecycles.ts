import { rebuildDayLayouts } from '../../../../utils/rebuildDayLayouts'

/**
 * Prevents a booking-table from being created or updated if it would cause
 * a table to be double-booked (overlapping time windows on the same date).
 *
 * Also triggers floor plan layout rebuild after a booking-table is created
 * or deleted, since that is when table assignments actually change.
 *
 * Only active bookings block a slot — canceled and no_show statuses are ignored.
 */

const BLOCKED_STATUSES = ['canceled', 'no_show']

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

async function checkTableAvailability(
  tableDocId: string,
  bookingDocId: string,
  excludeBookingTableDocId?: string,
) {
  // 1. Load the booking to know date, time, duration, status
  const booking = await strapi.documents('api::booking.booking').findOne({
    documentId: bookingDocId,
    fields: ['date', 'time', 'duration', 'status'],
  }) as { date?: string; time?: string; duration?: number; status?: string } | null

  if (!booking?.date || !booking?.time) return
  if (BLOCKED_STATUSES.includes(booking.status ?? '')) return

  const newStart = toMinutes(booking.time)
  const newEnd = newStart + (booking.duration ?? 90)

  // 2. Find all existing booking-tables for the same physical table
  const existingBts = await strapi.documents('api::booking-table.booking-table').findMany({
    filters: { table: { documentId: { $eq: tableDocId } } } as any,
    populate: { booking: { fields: ['date', 'time', 'duration', 'status'] } } as any,
  }) as Array<{ documentId: string; booking?: { date?: string; time?: string; duration?: number; status?: string } }>

  for (const bt of existingBts) {
    // Skip the record being updated (edit scenario)
    if (excludeBookingTableDocId && bt.documentId === excludeBookingTableDocId) continue

    const cb = bt.booking
    if (!cb?.date || !cb?.time) continue
    if (cb.date !== booking.date) continue
    if (BLOCKED_STATUSES.includes(cb.status ?? '')) continue

    const cStart = toMinutes(cb.time)
    const cEnd = cStart + (cb.duration ?? 90)

    // Overlap: [newStart, newEnd) intersects [cStart, cEnd)
    if (newStart < cEnd && newEnd > cStart) {
      const endH = Math.floor(newEnd / 60)
      const endM = newEnd % 60
      const pad = (n: number) => String(n).padStart(2, '0')
      throw new Error(
        `Table conflict: already booked on ${booking.date} from ${cb.time} ` +
        `to ${pad(Math.floor(cEnd / 60))}:${pad(cEnd % 60)}. ` +
        `Your booking (${booking.time}–${pad(endH)}:${pad(endM)}) overlaps.`,
      )
    }
  }
}

/**
 * Resolves booking date + restaurant integer ID from a booking FK value.
 * Handles plain integer IDs and Strapi 5 connect syntax: { set: [{ id }] } / { connect: [{ id }] }.
 */
async function getBookingContext(bookingRef: any): Promise<{ date: string; restaurantId: number } | null> {
  // Unwrap Strapi 5 Documents API connect/set syntax
  const entry = bookingRef?.set?.[0] ?? bookingRef?.connect?.[0] ?? bookingRef
  const bookingId = typeof entry === 'object' ? entry?.id : entry
  if (!bookingId) return null
  const booking = await strapi.db.query('api::booking.booking').findOne({
    where: { id: bookingId },
    populate: { restaurant: true },
  }) as any
  if (!booking?.date) return null
  const restaurantId = typeof booking.restaurant === 'object' ? booking.restaurant?.id : booking.restaurant
  if (!restaurantId) return null
  return { date: booking.date, restaurantId }
}

export default {
  async beforeDelete(event: any) {
    // Capture booking ref before the record is gone so afterDelete can rebuild
    const bt = await strapi.db.query('api::booking-table.booking-table').findOne({
      where: event.params.where,
      populate: { booking: true },
    }) as any
    event.state.bookingRef = bt?.booking
  },

  async afterCreate(event: any) {
    // In Strapi 5, event.result.booking is always undefined — read from the write payload instead
    const ctx = await getBookingContext(event.params.data?.booking)
    if (ctx) await rebuildDayLayouts(strapi, ctx.date, ctx.restaurantId)
    const io = (strapi as any).io
    if (io) io.emit('bookings:changed', { date: ctx?.date })
  },

  async afterDelete(event: any) {
    const ctx = await getBookingContext(event.state?.bookingRef)
    if (ctx) await rebuildDayLayouts(strapi, ctx.date, ctx.restaurantId)
    const io = (strapi as any).io
    if (io) io.emit('bookings:changed', { date: ctx?.date })
  },

  async beforeCreate(event: any) {
    const { data } = event.params
    const tableDocId = typeof data.table === 'object' ? data.table?.documentId : data.table
    const bookingDocId = typeof data.booking === 'object' ? data.booking?.documentId : data.booking
    if (!tableDocId || !bookingDocId) return
    await checkTableAvailability(tableDocId, bookingDocId)
  },

  async beforeUpdate(event: any) {
    const { data, where } = event.params
    // Only re-check if the table or booking is being changed
    if (!data.table && !data.booking) return

    const tableDocId = typeof data.table === 'object' ? data.table?.documentId : data.table
    const bookingDocId = typeof data.booking === 'object' ? data.booking?.documentId : data.booking
    if (!tableDocId || !bookingDocId) return

    // Resolve the current booking-table's documentId to exclude it from the conflict check
    const current = await strapi.documents('api::booking-table.booking-table').findOne({
      documentId: where.documentId,
      fields: ['documentId'],
    }) as { documentId?: string } | null

    await checkTableAvailability(tableDocId, bookingDocId, current?.documentId)
  },
}
