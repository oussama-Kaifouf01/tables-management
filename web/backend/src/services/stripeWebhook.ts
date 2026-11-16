import {
  fromStripeMinorUnits,
  stripeAccountRestaurantFields,
  type StripeMode,
} from './stripeConnect';

function accountIdForEvent(event: any) {
  return String(event?.account ?? event?.data?.object?.id ?? '').trim();
}

async function findRestaurantByStripeAccount(strapi: any, accountId: string, mode: StripeMode) {
  const field = mode === 'live' ? 'stripeLiveAccountId' : 'stripeTestAccountId';
  const restaurants = await strapi.documents('api::restaurant.restaurant').findMany({
    filters: { [field]: { $eq: accountId } },
    fields: ['documentId', field],
    pagination: { pageSize: 1 },
  });
  return restaurants?.[0] ?? null;
}

async function updateConnectedAccount(strapi: any, event: any, mode: StripeMode) {
  const account = event.data?.object;
  const accountId = String(event.account ?? account?.id ?? '').trim();
  if (!accountId) return;
  const restaurant = await findRestaurantByStripeAccount(strapi, accountId, mode);
  if (!restaurant) {
    strapi.log.warn(`[stripe-webhook] account.updated for unknown connected account ${accountId}.`);
    return;
  }
  await strapi.documents('api::restaurant.restaurant').update({
    documentId: restaurant.documentId,
    data: stripeAccountRestaurantFields(account, mode),
  });
}

async function findOrderForPaymentEvent(strapi: any, event: any, restaurantDocumentId: string, accountId: string) {
  const object = event.data?.object ?? {};
  const metadata = object.metadata ?? {};
  const documentId = String(metadata.orderDocumentId ?? '').trim();
  const paymentIntentId = String(
    object.object === 'payment_intent'
      ? object.id
      : object.payment_intent?.id ?? object.payment_intent ?? '',
  ).trim();
  const sessionId = object.object === 'checkout.session' ? String(object.id ?? '').trim() : '';
  const commonFields = [
    'documentId',
    'paymentMethod',
    'paymentStatus',
    'paymentProvider',
    'paymentProviderOrderId',
    'paymentProviderAccountId',
    'paymentProviderIntentId',
    'paymentAmount',
    'paymentRefundedAmount',
    'paymentCurrency',
    'paidAt',
    'metadata',
  ];
  const matchesOrder = (order: any) =>
    order &&
    order.paymentMethod === 'card' &&
    order.paymentProvider === 'stripe' &&
    String(order.paymentProviderAccountId ?? '') === accountId &&
    (!restaurantDocumentId || order.restaurant?.documentId === restaurantDocumentId);

  if (documentId) {
    const order = await strapi.documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: commonFields,
      populate: { restaurant: { fields: ['documentId'] } },
    });
    if (matchesOrder(order)) return order;
  }

  const field = paymentIntentId ? 'paymentProviderIntentId' : sessionId ? 'paymentProviderOrderId' : null;
  const value = paymentIntentId || sessionId;
  if (!field || !value) return null;
  const orders = await strapi.documents('api::customer-order.customer-order').findMany({
    filters: {
      paymentMethod: { $eq: 'card' },
      paymentProvider: { $eq: 'stripe' },
      ...(accountId ? { paymentProviderAccountId: { $eq: accountId } } : {}),
      [field]: { $eq: value },
      ...(restaurantDocumentId ? { restaurant: { documentId: { $eq: restaurantDocumentId } } } : {}),
    },
    fields: commonFields,
    populate: { restaurant: { fields: ['documentId'] } },
    pagination: { pageSize: 1 },
  });
  return orders?.[0] ?? null;
}

export async function processStripeWebhookEvent(strapi: any, event: any, mode: StripeMode) {
  const type = String(event?.type ?? '').trim();
  if (type === 'account.updated') {
    await updateConnectedAccount(strapi, event, mode);
    return;
  }

  const paymentStatuses = new Map<string, 'paid' | 'failed' | 'refunded'>([
    ['checkout.session.completed', 'paid'],
    ['checkout.session.async_payment_succeeded', 'paid'],
    ['checkout.session.async_payment_failed', 'failed'],
    ['checkout.session.expired', 'failed'],
    ['payment_intent.succeeded', 'paid'],
    ['payment_intent.payment_failed', 'failed'],
    ['payment_intent.canceled', 'failed'],
    ['charge.refunded', 'refunded'],
  ]);
  const requestedStatus = paymentStatuses.get(type);
  if (!requestedStatus) return;

  const object = event.data?.object ?? {};
  if (type === 'checkout.session.completed' && object.payment_status !== 'paid') return;
  const accountId = String(event.account ?? '').trim();
  const metadataRestaurantId = String(object?.metadata?.restaurantDocumentId ?? '').trim();
  const restaurant = accountId
    ? await findRestaurantByStripeAccount(strapi, accountId, mode)
    : metadataRestaurantId
      ? await strapi.documents('api::restaurant.restaurant').findOne({
          documentId: metadataRestaurantId,
          fields: ['documentId'],
        })
      : null;
  if (accountId && !restaurant) {
    strapi.log.warn(`[stripe-webhook] ${type} for unknown connected account ${accountId}.`);
    return;
  }
  const order = await findOrderForPaymentEvent(strapi, event, restaurant?.documentId ?? metadataRestaurantId, accountId);
  if (!order) {
    strapi.log.warn(`[stripe-webhook] ${type} for an unknown Stripe order${restaurant?.documentId ? ` on ${restaurant.documentId}` : ''}.`);
    return;
  }

  const data: Record<string, unknown> = {};
  if (requestedStatus === 'refunded') {
    const total = Number(object.amount ?? 0);
    const refunded = Number(object.amount_refunded ?? 0);
    data.paymentStatus = refunded >= total ? 'refunded' : 'partially_refunded';
    data.paymentRefundedAmount = fromStripeMinorUnits(refunded, String(object.currency ?? order.paymentCurrency ?? 'eur'));
  } else if (requestedStatus === 'paid') {
    if (['refunded', 'partially_refunded'].includes(order.paymentStatus)) return;
    data.paymentStatus = 'paid';
    data.paidAt = order.paidAt ?? new Date().toISOString();
  } else {
    if (order.paymentStatus !== 'pending') return;
    data.paymentStatus = 'failed';
  }

  const paymentIntentId = String(
    object.object === 'payment_intent'
      ? object.id
      : object.payment_intent?.id ?? object.payment_intent ?? order.paymentProviderIntentId ?? '',
  ).trim();
  if (paymentIntentId) data.paymentProviderIntentId = paymentIntentId;
  data.metadata = {
    ...(order.metadata ?? {}),
    stripe: {
      ...(order.metadata?.stripe ?? {}),
      paymentIntentId: paymentIntentId || order.metadata?.stripe?.paymentIntentId || null,
      latestEventId: event.id ?? null,
      latestEventType: type,
      latestEventAt: new Date().toISOString(),
      ...(type === 'charge.refunded'
        ? {
            lastRefundedAmount: fromStripeMinorUnits(Number(object.amount_refunded ?? 0), String(object.currency ?? order.paymentCurrency ?? 'eur')),
          }
        : {}),
    },
  };
  await strapi.documents('api::customer-order.customer-order').update({
    documentId: order.documentId,
    data,
  });
}
