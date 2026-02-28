import { rebuildDayLayouts } from '../../../../utils/rebuildDayLayouts'

/**
 * Trigger a layout rebuild when a booking's status changes (e.g. cancelled)
 * or when a booking is hard-deleted.
 *
 * NOTE: afterCreate is intentionally omitted — at booking creation time the
 * booking-tables haven't been attached yet, so there are no tables to combine.
 * The rebuild is triggered from the booking-table lifecycle instead.
 */
export default {
  async afterUpdate(event: any) {
    await triggerRebuild(event.result)
  },

  async afterDelete(event: any) {
    await triggerRebuild(event.result)
  },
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
