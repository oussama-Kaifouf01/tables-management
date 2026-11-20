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
  },
};
