import { triggerSheAnswersSync } from '../../../../services/sheAnswersSync';

export default {
  async afterUpdate(event: any) {
    // Only sync if SheAnswers is provisioned for this restaurant
    if (!event.result?.elevenlabsAgentId) return;

    const restaurantDbId =
      typeof event.result.id === 'number' ? event.result.id : null;
    if (!restaurantDbId) return;

    try {
      await triggerSheAnswersSync(strapi, restaurantDbId);
    } catch (err) {
      strapi.log.error('[SheAnswers] Auto-sync failed after restaurant update:', err);
    }
  },
};
