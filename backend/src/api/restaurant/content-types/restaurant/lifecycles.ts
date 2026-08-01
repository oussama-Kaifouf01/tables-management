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
  },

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
