import { provisionRestaurantAgent } from '../../../../services/sheAnswersProvision';
import { triggerSheAnswersSync } from '../../../../services/sheAnswersSync';
import { notifyRestaurantTopicReady } from '../../../../services/ntfy';

function normalizeDeliveryPricingData(data?: Record<string, any> | null) {
  if (!data) return;

  const hasFlatFee = Object.prototype.hasOwnProperty.call(data, 'deliveryFlatFee');
  const hasChargePerKm = Object.prototype.hasOwnProperty.call(data, 'deliveryChargePerKm');
  if (!hasFlatFee && !hasChargePerKm) return;

  const flatFee = hasFlatFee
    ? Math.max(0, Number(data.deliveryFlatFee ?? 0) || 0)
    : undefined;
  const chargePerKm = hasChargePerKm
    ? Math.max(0, Number(data.deliveryChargePerKm ?? 0) || 0)
    : undefined;

  if (hasFlatFee) data.deliveryFlatFee = flatFee;
  if (hasChargePerKm) data.deliveryChargePerKm = chargePerKm;

  if (flatFee !== undefined && flatFee > 0) {
    data.deliveryChargePerKm = 0;
  } else if (chargePerKm !== undefined && chargePerKm > 0) {
    data.deliveryFlatFee = 0;
  }
}

function normalizeAsapData(data?: Record<string, any> | null) {
  if (!data) return;

  const hasAcceptAsap = Object.prototype.hasOwnProperty.call(data, 'acceptAsapOrders');
  const hasMode = Object.prototype.hasOwnProperty.call(data, 'asapAvailabilityMode');
  if (hasAcceptAsap && !hasMode && typeof data.acceptAsapOrders === 'boolean') {
    data.asapAvailabilityMode = data.acceptAsapOrders ? 'manual_on' : 'manual_off';
    data.asapManualUntil = null;
  }

  if (data.asapAvailabilityMode === 'schedule' || data.asapAvailabilityMode === 'manual_off') {
    data.asapManualUntil = null;
  }
}

export default {
  async beforeCreate(event: any) {
    normalizeDeliveryPricingData(event.params?.data);
    normalizeAsapData(event.params?.data);
  },

  async beforeUpdate(event: any) {
    normalizeDeliveryPricingData(event.params?.data);
    normalizeAsapData(event.params?.data);
  },

  async afterCreate(event: any) {
    await notifyRestaurantTopicReady(event.result);
    if (event.result?.featureSheAnswers && event.result?.onboardingCompleted && !event.result?.elevenlabsAgentId) {
      try { await provisionRestaurantAgent(strapi, event.result.documentId, { allowOrders: true }); }
      catch (error) { strapi.log.error('[SheAnswers] Onboarding activation failed:', error); }
    }
  },

  async afterUpdate(event: any) {
    // Provision opted-in customers once onboarding context (hours/address) is complete.
    if (!event.result?.elevenlabsAgentId && event.result?.featureSheAnswers && event.result?.onboardingCompleted) {
      try { await provisionRestaurantAgent(strapi, event.result.documentId, { allowOrders: true }); }
      catch (error) { strapi.log.error('[SheAnswers] Onboarding activation failed:', error); }
      return;
    }
    // ID persistence is part of provisioning, not an edit to restaurant context.
    if (Object.prototype.hasOwnProperty.call(event.params?.data ?? {}, 'elevenlabsAgentId')) return;
    // Only sync if SheAnswers is provisioned for this restaurant
    if (!event.result?.elevenlabsAgentId) return;
    // A false value marks a custom-managed ElevenLabs agent. Settings and
    // opening-hour saves must not replace its prompt, tools, or knowledge base.
    if (event.result?.sheAnswersAllowPromptOverwrite === false) return;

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
