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
    if (status === 'paid') {
      io.emit('pos:orderPaid', { documentId: event.result?.documentId });
    }
    if (status === 'voided') {
      io.emit('pos:orderVoided', { documentId: event.result?.documentId });
    }
  },
};
