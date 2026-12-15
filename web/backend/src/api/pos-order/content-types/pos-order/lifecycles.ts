export default {
  async afterCreate(event: any) {
    const io = (strapi as any).io;
    if (io) {
      io.emit('pos:orderCreated', {
        documentId: event.result?.documentId,
        tableId: event.result?.table,
      });
    }
  },

  async afterUpdate(event: any) {
    const io = (strapi as any).io;
    if (!io) return;
    const status = event.result?.status;
    if (status === 'voided' && event.result?.documentId) {
      try {
        const allocations = await (strapi as any).documents('api::production-allocation.production-allocation').findMany({
          filters: { posOrder: { documentId: { $eq: event.result.documentId } }, status: { $notIn: ['cancelled', 'ready'] } },
          fields: ['documentId'], pagination: { pageSize: 100 },
        });
        for (const allocation of allocations ?? []) await (strapi as any).documents('api::production-allocation.production-allocation').update({ documentId: allocation.documentId, data: { status: 'cancelled' } });
        if (io) io.emit('production:changed', { posOrderDocumentId: event.result.documentId });
      } catch (error: any) {
        ;(strapi as any).log.warn(`POS production allocation release failed: ${error?.message ?? error}`);
      }
    }
    if (status === 'paid') {
      io.emit('pos:orderPaid', { documentId: event.result?.documentId });
    }
    if (status === 'voided') {
      io.emit('pos:orderVoided', { documentId: event.result?.documentId });
    }
  },
};
