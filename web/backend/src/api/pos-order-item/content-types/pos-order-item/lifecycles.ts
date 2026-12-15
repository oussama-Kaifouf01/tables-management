import { getProductionSettings, productionWeight } from '../../../../services/productionAllocator'

async function syncSharedProductionAllocation(orderDocumentId: string | null | undefined) {
  if (!orderDocumentId) return
  try {
    const strapiInstance: any = strapi
    const order: any = await strapiInstance.documents('api::pos-order.pos-order').findOne({
      documentId: orderDocumentId,
      populate: {
        restaurant: { fields: ['documentId', 'productionSettings'] },
        orderItems: { populate: { menuItem: { fields: ['documentId', 'name', 'soldByWeight', 'productionWeight'] }, variant: { fields: ['documentId'] } } },
      },
    })
    const settings = getProductionSettings(order?.restaurant)
    if (!settings || !order?.slotKey || !order?.slotStartAt || !order?.slotEndAt) return
    const activeItems = (order.orderItems ?? []).filter((item: any) => item.status !== 'voided')
    const allocatedItems = activeItems.map((item: any) => ({
      menuItemDocumentId: item.menuItem?.documentId ?? null,
      menuItemName: item.menuItem?.name ?? 'Item',
      variantDocumentId: item.variant?.documentId ?? null,
      quantity: Math.max(1, Number(item.quantity) || 1),
      capacityUnits: productionWeight({ menuItemDocumentId: item.menuItem?.documentId ?? '', variantDocumentId: item.variant?.documentId, quantity: item.quantity, weightGrams: item.weightGrams }, item.menuItem, settings) * Math.max(1, Number(item.quantity) || 1),
    })).filter((item: any) => item.menuItemDocumentId)
    const capacityUnits = allocatedItems.reduce((sum: number, item: any) => sum + item.capacityUnits, 0)
    const existing = await strapiInstance.documents('api::production-allocation.production-allocation').findMany({
      filters: { posOrder: { documentId: { $eq: orderDocumentId } }, slotKey: { $eq: String(order.slotKey) } },
      fields: ['documentId'], pagination: { pageSize: 10 },
    })
    for (const allocation of existing ?? []) await strapiInstance.documents('api::production-allocation.production-allocation').delete({ documentId: allocation.documentId })
    if (capacityUnits <= 0) return
    await strapiInstance.documents('api::production-allocation.production-allocation').create({
      data: {
        restaurant: order.restaurant.documentId,
        posOrder: order.documentId,
        productionDestinationKey: settings.destinationKey,
        operationalBusinessDate: String(order.slotKey).slice(0, 10),
        slotKey: String(order.slotKey),
        slotStartAt: order.slotStartAt,
        slotEndAt: order.slotEndAt,
        allocatedItems,
        capacityUnits,
        status: 'planned',
      },
    })
  } catch (error: any) {
    ;(strapi as any).log.warn(`Shared production allocation sync failed for POS order ${orderDocumentId}: ${error?.message ?? error}`)
  }
}

async function recordItemEvent(result: any, action: string) {
  try {
    if (!result?.documentId) return;
    const item = await (strapi as any).documents('api::pos-order-item.pos-order-item').findOne({
      documentId: result.documentId,
      populate: { order: { populate: { restaurant: { fields: ['documentId'] } } }, menuItem: { fields: ['name'] } },
    });
    const restaurantId = item?.order?.restaurant?.documentId;
    if (!restaurantId) return;
    await (strapi as any).documents('api::pos-audit-log.pos-audit-log').create({
      data: {
        action,
        entityType: 'pos-order-item',
        entityId: item.documentId,
        afterState: {
          orderDocumentId: item.order?.documentId,
          itemName: item.menuItem?.name,
          quantity: item.quantity,
          status: item.status,
        },
        occurredAt: new Date().toISOString(),
        restaurant: restaurantId,
      },
    });
  } catch (error: any) {
    (strapi as any).log.warn('POS item timeline write failed:', error?.message);
  }
}

export default {
  async afterCreate(event: any) {
    const io = (strapi as any).io;
    if (io) {
      io.emit('pos:kitchenUpdate', {
        status: event.result?.status,
        orderId: event.result?.order,
      });
    }
    await recordItemEvent(event.result, 'ITEM_ADDED');
    await syncSharedProductionAllocation(event.result?.order?.documentId ?? event.result?.order);
  },

  async afterUpdate(event: any) {
    const io = (strapi as any).io;
    if (io) {
      io.emit('pos:kitchenUpdate', {
        status: event.result?.status,
        orderId: event.result?.order,
      });
    }
    await recordItemEvent(event.result, event.result?.status === 'voided' ? 'ITEM_CANCELLED' : 'ITEM_MODIFIED');
    await syncSharedProductionAllocation(event.result?.order?.documentId ?? event.result?.order);
  },
};
