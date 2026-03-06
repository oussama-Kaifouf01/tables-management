import { Core } from '@strapi/strapi';
import crypto from 'crypto';

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  async list(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const restaurant = await strapi.documents('api::restaurant.restaurant').findFirst({
      filters: { user: { id: user.id } } as any,
    });
    if (!restaurant) return ctx.notFound('Restaurant not found');

    const keys = await strapi.documents('api::api-key.api-key').findMany({
      filters: { restaurant: { documentId: restaurant.documentId }, active: true } as any,
      sort: 'createdAt:desc',
    });

    ctx.body = { data: keys };
  },

  async generate(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();

    const restaurant = await strapi.documents('api::restaurant.restaurant').findFirst({
      filters: { user: { id: user.id } } as any,
    });
    if (!restaurant) return ctx.notFound('Restaurant not found');

    const plainKey = crypto.randomBytes(32).toString('hex');
    const keyHash = crypto.createHash('sha256').update(plainKey).digest('hex');
    const displaySuffix = plainKey.slice(-8);
    const bookosId = `ak_${Date.now()}`;

    await strapi.documents('api::api-key.api-key').create({
      data: {
        bookosId,
        keyHash,
        displaySuffix,
        active: true,
        restaurant: restaurant.documentId,
      } as any,
    });

    ctx.body = { plainKey, displaySuffix };
  },

  async revoke(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const { id } = ctx.params;

    const key = await strapi.documents('api::api-key.api-key').findOne({
      documentId: id,
      populate: { restaurant: { populate: { user: true } } } as any,
    });
    if (!key) return ctx.notFound();
    if ((key as any).restaurant?.user?.id !== user.id) return ctx.forbidden();

    await strapi.documents('api::api-key.api-key').update({
      documentId: id,
      data: { active: false } as any,
    });

    ctx.body = { success: true };
  },
});
