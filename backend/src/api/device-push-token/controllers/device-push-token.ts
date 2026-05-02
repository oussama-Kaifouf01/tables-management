import { factories } from '@strapi/strapi';

export default factories.createCoreController(
  'api::device-push-token.device-push-token' as any,
  ({ strapi }) => ({
    async create(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();

      const body = (ctx.request.body?.data ?? ctx.request.body) as Record<string, unknown>;
      const token = body.token as string | undefined;
      const platform = body.platform as 'ios' | 'android' | undefined;
      const deviceName = (body.deviceName as string | undefined) ?? '';

      if (!token || !platform) {
        return ctx.badRequest('token and platform are required');
      }

      // Resolve the user's restaurant
      const restaurants = await (strapi as any)
        .documents('api::restaurant.restaurant')
        .findMany({ filters: { user: { id: { $eq: user.id } } }, fields: ['documentId'] });
      const restaurant = restaurants?.[0];
      if (!restaurant) return ctx.badRequest('User has no restaurant');

      // Upsert: if a row already exists for this token, update it; else create
      const existing = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findMany({ filters: { token: { $eq: token } }, fields: ['documentId'] });

      const data = {
        token,
        platform,
        deviceName,
        lastSeenAt: new Date().toISOString(),
        restaurant: restaurant.documentId,
        user: user.id,
      };

      let saved;
      if (existing?.[0]) {
        saved = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .update({ documentId: existing[0].documentId, data });
      } else {
        saved = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .create({ data });
      }

      ctx.status = 201;
      return { data: { documentId: saved.documentId, token: saved.token } };
    },

    async find(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();
      const items = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findMany({ filters: { user: { id: { $eq: user.id } } } });
      return { data: items };
    },

    async delete(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();
      const { id: documentId } = ctx.params;
      const found = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findOne({ documentId, populate: { user: { fields: ['id'] } } });
      if (!found) return ctx.notFound();
      if (found.user?.id !== user.id) return ctx.forbidden();
      await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .delete({ documentId });
      return { data: { documentId } };
    },
  }),
);
