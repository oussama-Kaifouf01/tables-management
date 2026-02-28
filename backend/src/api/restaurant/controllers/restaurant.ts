import { factories } from '@strapi/strapi';

export default factories.createCoreController('api::restaurant.restaurant', ({ strapi }) => ({
  async create(ctx) {
    await this.validateQuery(ctx);
    const sanitizedQuery = await this.sanitizeQuery(ctx);

    // Sanitize the request body fields (excludes restricted fields like 'user')
    const { data } = ctx.request.body as { data?: Record<string, unknown> };
    const sanitizedInput = await this.sanitizeInput(data ?? {}, ctx) as Record<string, unknown>;

    // Inject the authenticated user server-side after sanitization
    const document = await (strapi as any).documents('api::restaurant.restaurant').create({
      ...sanitizedQuery,
      data: {
        ...sanitizedInput,
        user: ctx.state.user.id,
      },
    });

    const sanitizedOutput = await this.sanitizeOutput(document, ctx);
    return this.transformResponse(sanitizedOutput);
  },

  async findMe(ctx) {
    // Return the restaurant owned by the authenticated user
    const entities = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      populate: { address: true },
    });

    const sanitizedEntities = await this.sanitizeOutput(entities, ctx);
    return this.transformResponse(sanitizedEntities);
  },
}));
