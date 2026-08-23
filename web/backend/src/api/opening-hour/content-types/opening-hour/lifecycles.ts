import { triggerSheAnswersSync } from '../../../../services/sheAnswersSync';

export default {
  async afterCreate(event: any) {
    await maybeSyncForRestaurant(event.result?.restaurant);
  },
  async afterUpdate(event: any) {
    await maybeSyncForRestaurant(event.result?.restaurant);
  },
  async afterDelete(event: any) {
    await maybeSyncForRestaurant(event.result?.restaurant);
  },
};

async function maybeSyncForRestaurant(restaurantRef: any) {
  // restaurantRef may be a relation object { id, documentId } or just an integer id
  const restaurantDbId =
    typeof restaurantRef === 'object' && restaurantRef !== null
      ? restaurantRef.id
      : typeof restaurantRef === 'number'
      ? restaurantRef
      : null;

  if (!restaurantDbId) return;

  try {
    await triggerSheAnswersSync(strapi, restaurantDbId);
  } catch (err) {
    strapi.log.error('[SheAnswers] Auto-sync failed after opening-hour change:', err);
  }
}
