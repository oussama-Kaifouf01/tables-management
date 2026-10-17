import {
  getRestaurantRevolutConfig,
  retrieveRevolutOrder,
} from './revolutMerchant';

export type ReconciledPaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export function mapRevolutPaymentStatus(revolutOrder: any): ReconciledPaymentStatus {
  const candidates = [
    revolutOrder?.state,
    revolutOrder?.status,
    ...(Array.isArray(revolutOrder?.payments)
      ? revolutOrder.payments.flatMap((payment: any) => [payment?.state, payment?.status])
      : []),
  ]
    .map((value) => String(value ?? '').trim().toLowerCase())
    .filter(Boolean);

  if (candidates.some((value) => ['refunded', 'partially_refunded', 'order_refunded'].includes(value))) return 'refunded';
  if (candidates.some((value) => [
    'completed',
    'paid',
    'captured',
    'authorised',
    'authorized',
    'order_completed',
    'order_authorised',
    'order_authorized',
    'payment_completed',
    'succeeded',
    'success',
    'settled',
  ].includes(value))) return 'paid';
  if (candidates.some((value) => [
    'failed',
    'cancelled',
    'canceled',
    'declined',
    'expired',
    'order_cancelled',
    'order_canceled',
    'order_failed',
  ].includes(value))) return 'failed';
  return 'pending';
}

function revolutStatusLabel(revolutOrder: any): string | null {
  return String(revolutOrder?.state ?? revolutOrder?.status ?? '').trim() || null;
}

async function hydrateOrder(strapiInstance: any, documentId: string) {
  return strapiInstance.documents('api::customer-order.customer-order').findOne({
    documentId,
    populate: {
      restaurant: { fields: ['name', 'slug', 'timezoneId', 'currency'] },
      preOrderItems: { populate: { menuItem: { fields: ['documentId', 'name', 'basePrice'] } } },
    },
  });
}

export async function refreshRevolutOrderPaymentStatus(
  strapiInstance: any,
  order: any,
  options: { source?: string } = {},
) {
  if (!order?.documentId) return { order, changed: false, skipped: true, reason: 'missing-order' };
  if (order.paymentMethod !== 'card' || order.paymentProvider !== 'revolut' || !order.paymentProviderOrderId) {
    return { order, changed: false, skipped: true, reason: 'not-revolut-card-order' };
  }

  const revolutConfig = getRestaurantRevolutConfig(order.restaurant);
  if (!revolutConfig.apiConfigured) {
    return { order, changed: false, skipped: true, reason: 'revolut-not-configured' };
  }

  const checkedAt = new Date().toISOString();
  const revolutOrder = await retrieveRevolutOrder({
    apiKey: revolutConfig.apiKey,
    environment: revolutConfig.environment,
    orderId: order.paymentProviderOrderId,
  });
  const nextPaymentStatus = mapRevolutPaymentStatus(revolutOrder);
  const previousPaymentStatus = order.paymentStatus ?? 'pending';
  const shouldRelease = nextPaymentStatus === 'paid';
  const shouldCancelRequest = nextPaymentStatus === 'failed' && order.status === 'request';
  const shouldUpdate =
    nextPaymentStatus !== previousPaymentStatus ||
    shouldRelease ||
    shouldCancelRequest ||
    options.source === 'public-payment-status';

  if (!shouldUpdate) {
    return {
      order,
      changed: false,
      skipped: false,
      previousPaymentStatus,
      nextPaymentStatus,
      revolutStatus: revolutStatusLabel(revolutOrder),
    };
  }

  const updated = await strapiInstance.documents('api::customer-order.customer-order').update({
    documentId: order.documentId,
    data: {
      paymentStatus: nextPaymentStatus,
      ...(nextPaymentStatus === 'failed' && order.status === 'request' ? { status: 'canceled' } : {}),
      ...(shouldRelease
        ? {
            ...(order.paidAt ? {} : { paidAt: checkedAt }),
            sendNotification: true,
            seenByRestaurant: false,
          }
        : {}),
      metadata: {
        ...(order.metadata ?? {}),
        revolut: {
          ...((order.metadata ?? {}) as any).revolut,
          lastStatus: revolutStatusLabel(revolutOrder),
          lastCheckedAt: checkedAt,
          lastCheckedBy: options.source ?? 'reconciliation',
          ...(nextPaymentStatus !== previousPaymentStatus
            ? {
                previousPaymentStatus,
                reconciledPaymentStatus: nextPaymentStatus,
                reconciledAt: checkedAt,
              }
            : {}),
        },
      },
    },
  });

  return {
    order: await hydrateOrder(strapiInstance, updated.documentId) ?? updated,
    changed: nextPaymentStatus !== previousPaymentStatus,
    skipped: false,
    previousPaymentStatus,
    nextPaymentStatus,
    revolutStatus: revolutStatusLabel(revolutOrder),
  };
}

export async function reconcilePendingRevolutOrders(
  strapiInstance: any,
  options: { limit?: number; maxAgeHours?: number; source?: string } = {},
) {
  const limit = Math.max(1, Math.min(100, Number(options.limit ?? 50) || 50));
  const maxAgeHours = Math.max(1, Number(options.maxAgeHours ?? 72) || 72);
  const createdAfter = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000).toISOString();
  const pendingOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
    filters: {
      paymentMethod: { $eq: 'card' },
      paymentProvider: { $eq: 'revolut' },
      paymentStatus: { $eq: 'pending' },
      paymentProviderOrderId: { $notNull: true },
      createdAt: { $gte: createdAfter },
    },
    fields: [
      'documentId',
      'bookosId',
      'paymentMethod',
      'paymentStatus',
      'paymentProvider',
      'paymentProviderOrderId',
      'status',
      'paidAt',
      'metadata',
      'createdAt',
    ],
    populate: { restaurant: true },
    sort: ['createdAt:asc'],
    pagination: { pageSize: limit },
  });

  const results = [];
  for (const order of pendingOrders ?? []) {
    try {
      const result = await refreshRevolutOrderPaymentStatus(strapiInstance, order, {
        source: options.source ?? 'scheduled-reconciliation',
      });
      results.push({
        documentId: order.documentId,
        changed: result.changed,
        previousPaymentStatus: result.previousPaymentStatus,
        nextPaymentStatus: result.nextPaymentStatus,
        revolutStatus: result.revolutStatus,
      });
    } catch (err: any) {
      strapiInstance.log.warn(
        `[revolut-reconciliation] ${order.documentId} failed: ${err?.message ?? err}`,
      );
      results.push({
        documentId: order.documentId,
        changed: false,
        error: err?.message ?? String(err),
      });
    }
  }

  return {
    scanned: pendingOrders?.length ?? 0,
    changed: results.filter((result) => result.changed).length,
    results,
  };
}
