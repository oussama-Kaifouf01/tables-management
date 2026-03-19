import { factories } from '@strapi/strapi'

const BLOCKED_STATUSES = ['canceled', 'no_show']

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

async function checkConflict(tableDocId: string, bookingDocId: string) {
  const db = strapi.db.connection // raw Knex instance

  // Resolve integer IDs via raw SQL (documentId → id)
  const tableRow = await db('tables').where({ document_id: tableDocId }).select('id').first()
  const bookingRow = await db('bookings').where({ document_id: bookingDocId }).select('id', 'date', 'time', 'duration', 'status').first()

  strapi.log.info(`[checkConflict] tableRow=${JSON.stringify(tableRow)} bookingRow=${JSON.stringify(bookingRow)}`)

  if (!tableRow || !bookingRow?.date || !bookingRow?.time) return
  if (BLOCKED_STATUSES.includes(bookingRow.status ?? '')) return

  const newStart = toMinutes(bookingRow.time)
  const newEnd = newStart + (bookingRow.duration ?? 90)

  // Find all booking-tables for this table (via link table)
  const existingBts = await db('booking_tables as bt')
    .join('booking_tables_table_lnk as bttl', 'bttl.booking_table_id', 'bt.id')
    .join('booking_tables_booking_lnk as btbl', 'btbl.booking_table_id', 'bt.id')
    .join('bookings as b', 'b.id', 'btbl.booking_id')
    .where('bttl.table_id', tableRow.id)
    .select('b.date', 'b.time', 'b.duration', 'b.status')

  strapi.log.info(`[checkConflict] existingBts for table ${tableRow.id}: ${JSON.stringify(existingBts)}`)

  for (const cb of existingBts) {
    if (!cb.date || !cb.time) continue
    if (cb.date !== bookingRow.date) continue
    if (BLOCKED_STATUSES.includes(cb.status ?? '')) continue

    const cStart = toMinutes(cb.time)
    const cEnd = cStart + (cb.duration ?? 90)

    if (newStart < cEnd && newEnd > cStart) {
      const pad = (n: number) => String(n).padStart(2, '0')
      throw new Error(
        `Table conflict: already booked on ${bookingRow.date} from ${cb.time} ` +
        `to ${pad(Math.floor(cEnd / 60))}:${pad(cEnd % 60)}. ` +
        `Your booking (${bookingRow.time}–${pad(Math.floor(newEnd / 60))}:${pad(newEnd % 60)}) overlaps.`,
      )
    }
  }
}

export default factories.createCoreController('api::booking-table.booking-table', ({ strapi }) => ({
  async create(ctx) {
    const body = ctx.request.body as any
    const data = body?.data ?? {}

    const tableDocId: string | undefined = typeof data.table === 'string' ? data.table : data.table?.documentId
    const bookingDocId: string | undefined = typeof data.booking === 'string' ? data.booking : data.booking?.documentId

    strapi.log.info(`[booking-table create] tableDocId=${tableDocId} bookingDocId=${bookingDocId}`)

    if (tableDocId && bookingDocId) {
      try {
        await checkConflict(tableDocId, bookingDocId)
      } catch (err: any) {
        return ctx.conflict(err.message)
      }
    }

    return super.create(ctx)
  },
}))
