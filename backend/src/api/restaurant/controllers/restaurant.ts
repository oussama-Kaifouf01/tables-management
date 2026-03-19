import { factories } from '@strapi/strapi';
import { PLAN_LIMITS, getMonthlyBookingCounts, type Plan } from '../../../utils/planLimits';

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

  async findMeUsage(ctx) {
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: ['documentId', 'plan', 'sheAnswersTestCallsUsed'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const plan: Plan = restaurant.plan ?? 'free';
    const limits = PLAN_LIMITS[plan];
    const { manual, customerPage } = await getMonthlyBookingCounts(strapiInstance, restaurant.documentId);

    const now = new Date();
    return ctx.send({
      data: {
        plan,
        currentPeriod: {
          year: now.getUTCFullYear(),
          month: now.getUTCMonth() + 1,
        },
        usage: {
          manualBookings: {
            used: manual,
            limit: limits.monthlyManualBookings === Infinity ? null : limits.monthlyManualBookings,
          },
          customerPageBookings: {
            used: customerPage,
            limit: limits.monthlyCustomerPageBookings === Infinity ? null : limits.monthlyCustomerPageBookings,
          },
          sheAnswersTestCalls: {
            used: restaurant.sheAnswersTestCallsUsed ?? 0,
            limit: limits.sheAnswersTestCalls === Infinity ? null : limits.sheAnswersTestCalls,
          },
        },
        features: {
          phoneNumberAllowed: limits.phoneNumberAllowed,
          whatsappAllowed: limits.whatsappAllowed,
          sheAnswersMonthlyCallCap: limits.sheAnswersMonthlyCallCap === Infinity ? null : limits.sheAnswersMonthlyCallCap,
          posEnabled: limits.posEnabled,
        },
      },
    });
  },
}));
