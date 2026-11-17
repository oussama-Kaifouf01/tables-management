import { factories } from '@strapi/strapi';
import { fromStripeMinorUnits, refundStripePayment, type StripeMode } from '../../../services/stripeConnect';

function visibleOrderFilters(existingFilters: any) {
  return {
    $and: [
      existingFilters ?? {},
      {
        $or: [
          { paymentMethod: { $ne: 'card' } },
          { paymentStatus: { $in: ['paid', 'partially_refunded', 'refunded'] } },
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

  async refundStripeOrder(ctx) {
    const strapiInstance = strapi as any;
    const documentId = String(ctx.params?.documentId ?? '').trim();
    const userId = ctx.state.user?.id;
    if (!documentId || !userId) return ctx.badRequest('Missing order or authenticated user.');

    const order = await strapiInstance.documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'paymentMethod',
        'paymentStatus',
        'paymentProvider',
        'paymentProviderOrderId',
        'paymentProviderAccountId',
        'paymentProviderIntentId',
        'paymentEnvironment',
        'paymentAmount',
        'paymentRefundedAmount',
        'paymentCurrency',
        'metadata',
      ],
      populate: { restaurant: { fields: ['documentId', 'stripeCredentialMode', 'stripeEnvironment', 'stripeTestSecretKey', 'stripeLiveSecretKey'] } },
    });
    if (!order) return ctx.notFound('Order not found.');

    const ownedRestaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: {
        documentId: { $eq: order.restaurant?.documentId },
        user: { id: { $eq: userId } },
      },
      fields: ['documentId', 'stripeCredentialMode', 'stripeEnvironment', 'stripeTestSecretKey', 'stripeLiveSecretKey'],
      pagination: { pageSize: 1 },
    });
    if (!ownedRestaurants?.length) return ctx.forbidden('You do not have access to this order.');
    if (order.paymentMethod !== 'card' || order.paymentProvider !== 'stripe') {
      return ctx.badRequest('Only Stripe card payments can be refunded here.');
    }
    if (!['paid', 'partially_refunded'].includes(order.paymentStatus)) {
      return ctx.badRequest('This order does not have a refundable payment.');
    }

    const stripePaymentIntentId = String(order.paymentProviderIntentId ?? order.metadata?.stripe?.paymentIntentId ?? '').trim();
    const accountId = String(order.paymentProviderAccountId ?? '').trim();
    const mode: StripeMode = order.paymentEnvironment === 'production' ? 'live' : 'test';
    const direct = order.restaurant?.stripeCredentialMode === 'direct';
    if (!stripePaymentIntentId || (mode === 'live' && !direct && !accountId)) {
      return ctx.badRequest('Stripe payment details are missing for this order.');
    }
    const remainingAmount = Math.max(
      0,
      Number(order.paymentAmount ?? 0) - Number(order.paymentRefundedAmount ?? 0),
    );
    if (remainingAmount <= 0) return ctx.badRequest('This payment has already been fully refunded.');

    try {
      const refund = await refundStripePayment({
        restaurant: order.restaurant,
        paymentIntentId: stripePaymentIntentId,
        accountId: accountId || undefined,
        amount: remainingAmount,
        currency: String(order.paymentCurrency ?? 'EUR'),
        mode,
        idempotencyKey: `order_${order.documentId}_${mode}_refund`,
      });
      if (refund?.status === 'failed' || refund?.status === 'canceled') {
        return ctx.badRequest('Stripe could not refund this payment.');
      }

      const refundedAmount = fromStripeMinorUnits(Number(refund?.amount ?? 0), String(order.paymentCurrency ?? 'EUR'));
      const isRefunded = refund?.status === 'succeeded' && refundedAmount >= remainingAmount - 0.01;
      const paymentRefundedAmount = Math.min(
        Number(order.paymentAmount ?? 0),
        Number(order.paymentRefundedAmount ?? 0) + refundedAmount,
      );
      const updatedOrder = await strapiInstance.documents('api::customer-order.customer-order').update({
        documentId,
        data: {
          ...(isRefunded
            ? {
                paymentStatus: 'refunded',
                paymentRefundedAmount,
              }
            : {}),
          metadata: {
            ...(order.metadata ?? {}),
            stripe: {
              ...(order.metadata?.stripe ?? {}),
              lastRefundId: refund?.id ?? null,
              lastRefundStatus: refund?.status ?? 'pending',
              lastRefundAt: new Date().toISOString(),
            },
          },
        },
      });
      ctx.body = {
        data: {
          documentId: updatedOrder.documentId,
          paymentStatus: updatedOrder.paymentStatus,
          refundStatus: refund?.status ?? 'pending',
        },
      };
    } catch (error: any) {
      strapiInstance.log.warn(`[stripe-refund] ${documentId} failed: ${error?.message ?? error}`);
      return ctx.badGateway('Stripe could not process the refund. Please try again later.');
    }
  },
}));
