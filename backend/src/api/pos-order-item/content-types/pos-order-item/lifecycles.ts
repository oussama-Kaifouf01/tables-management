export default {
  async afterCreate(event: any) {
    const io = (strapi as any).io;
    if (io) {
      io.emit('pos:kitchenUpdate', {
        status: event.result?.status,
        orderId: event.result?.order,
      });
    }
  },

  async afterUpdate(event: any) {
    const io = (strapi as any).io;
    if (io) {
      io.emit('pos:kitchenUpdate', {
        status: event.result?.status,
        orderId: event.result?.order,
      });
    }
  },
};
