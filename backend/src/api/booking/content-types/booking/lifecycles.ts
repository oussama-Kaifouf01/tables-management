import { rebuildDayLayouts } from '../../../../utils/rebuildDayLayouts'

function emitBookingsChanged(result: any) {
  const io = (strapi as any).io
  if (io) io.emit('bookings:changed', { date: result?.date })
}

function emitBookingNew(result: any) {
  const io = (strapi as any).io
  if (!io || !result) return
  io.emit('booking:new', {
    guestName: result.guest?.name ?? 'Guest',
    date: result.date,
    time: result.time,
    people: result.people,
    documentId: result.documentId,
  })
}

async function triggerRebuild(result: any) {
  if (!result?.date) return
  const restaurantId: number | undefined =
    typeof result.restaurant === 'object'
      ? result.restaurant?.id
      : result.restaurant
  if (!restaurantId) return
  try {
    await rebuildDayLayouts(strapi, result.date, restaurantId)
  } catch (err) {
    strapi.log.error('[rebuildDayLayouts] failed:', err)
  }
}

export default {
  async afterCreate(event: any) {
    emitBookingsChanged(event.result)
    emitBookingNew(event.result)
  },

  async afterUpdate(event: any) {
    await triggerRebuild(event.result)
    emitBookingsChanged(event.result)
  },

  async afterDelete(event: any) {
    await triggerRebuild(event.result)
    emitBookingsChanged(event.result)
  },
}
