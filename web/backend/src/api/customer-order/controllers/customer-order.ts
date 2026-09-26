import { factories } from '@strapi/strapi';

function visibleOrderFilters(existingFilters: any) {
  return {
    $and: [
      existingFilters ?? {},
      {
        $or: [
          { paymentMethod: { $ne: 'card' } },
          { paymentStatus: { $eq: 'paid' } },
        ],
      },
    ],
  };
}

export default factories.createCoreController('api::customer-order.customer-order' as any, () => ({
  async find(ctx) {
    ctx.query = {
      ...ctx.query,
      filters: visibleOrderFilters((ctx.query as any)?.filters),
    };
    return await super.find(ctx);
  },
}));
