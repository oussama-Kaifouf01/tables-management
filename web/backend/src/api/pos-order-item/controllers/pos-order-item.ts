import { factories } from '@strapi/strapi';
import { effectiveMenuItemBasePrice } from '../../../utils/menuItemPromotion';

const TAX_CLASS_RATE: Record<string, number> = {
  standard: 0.2,
  reduced: 0.1,
  zero: 0,
};

function relationDocumentId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object') {
    const documentId = (value as { documentId?: unknown }).documentId;
    if (typeof documentId === 'string' && documentId.trim()) return documentId.trim();
  }
  return null;
}

async function userOwnsRestaurant(strapiInstance: any, userId: number, restaurantDocumentId: string) {
  const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
    filters: {
      documentId: { $eq: restaurantDocumentId },
      user: { id: { $eq: userId } },
    },
    fields: ['documentId'],
    pagination: { pageSize: 1 },
  });

  return restaurants.length > 0;
}

function modifierDocumentIds(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return [];
  return Object.keys(input as Record<string, unknown>).filter(Boolean);
}

export default factories.createCoreController('api::pos-order-item.pos-order-item', ({ strapi }) => ({
  async create(ctx) {
    const body = ctx.request.body as any;
    const data = body?.data ?? {};
    const orderDocumentId = relationDocumentId(data.order);
    const menuItemDocumentId = relationDocumentId(data.menuItem);
    const variantDocumentId = relationDocumentId(data.variant);
    const clientRequestId = typeof data.clientRequestId === 'string' ? data.clientRequestId.trim() : '';

    if (clientRequestId) {
      const existing: any[] = await (strapi.documents('api::pos-order-item.pos-order-item') as any).findMany({
        filters: { clientRequestId: { $eq: clientRequestId } },
        populate: { order: { populate: { restaurant: { fields: ['documentId'] } } }, menuItem: true, variant: true },
        pagination: { pageSize: 1 },
      });
      if (existing?.[0]) {
        if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing[0].order?.restaurant?.documentId ?? '')) return ctx.forbidden();
        return ctx.send({ data: existing[0] });
      }
    }

    if (!orderDocumentId) return ctx.badRequest('order is required');
    if (!menuItemDocumentId) return ctx.badRequest('menuItem is required');

    const order = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: orderDocumentId,
      populate: { restaurant: { fields: ['documentId', 'timezoneId'] } },
    });

    if (!order) return ctx.notFound('Order not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, order.restaurant?.documentId ?? '')) {
      return ctx.forbidden();
    }
    if (['paid', 'voided', 'closed'].includes(order.status)) {
      return ctx.badRequest(`Cannot add an item to an order with status '${order.status}'`);
    }

    const menuItems = await strapi.documents('api::menu-item.menu-item').findMany({
      filters: {
        documentId: { $eq: menuItemDocumentId },
        restaurant: { documentId: { $eq: order.restaurant.documentId } },
        deleted: { $ne: true },
      },
      populate: { variants: true },
      pagination: { pageSize: 1 },
    });
    const menuItem = menuItems[0] as any;

    if (!menuItem) return ctx.badRequest('Menu item not found');
    if (menuItem.isAvailable === false) return ctx.badRequest(`${menuItem.name} is unavailable`);
    if (menuItem.orderRole === 'child_only') return ctx.badRequest(`${menuItem.name} cannot be ordered on its own`);
    if (menuItem.stockTracking && Number(menuItem.stockCount ?? 0) <= 0) {
      return ctx.badRequest(`${menuItem.name} is out of stock`);
    }

    let variant: any = null;
    if (variantDocumentId) {
      variant = (menuItem.variants ?? []).find((entry: any) => entry.documentId === variantDocumentId);
      if (!variant) return ctx.badRequest('Variant does not belong to this menu item');
      if (variant.isAvailable === false) return ctx.badRequest(`${variant.name} is unavailable`);
    }

    const selectedModifierDocumentIds = modifierDocumentIds(data.modifiers);
    const modifiers = selectedModifierDocumentIds.length > 0
      ? await strapi.documents('api::menu-modifier.menu-modifier').findMany({
          filters: {
            documentId: { $in: selectedModifierDocumentIds },
            menuItem: { documentId: { $eq: menuItemDocumentId } },
          },
          fields: ['documentId', 'priceDelta'],
          pagination: { pageSize: 100 },
        })
      : [];
    if (modifiers.length !== selectedModifierDocumentIds.length) {
      return ctx.badRequest('One or more modifiers do not belong to this menu item');
    }
    const modifierTotal = modifiers.reduce((sum: number, modifier: any) => sum + Number(modifier.priceDelta ?? 0), 0);
    let weightGrams: number | undefined;
    if (menuItem.soldByWeight === true) {
      weightGrams = Number(data.weightGrams);
      const minimumWeightGrams = Math.max(1, Number(menuItem.minimumWeightGrams) || 1);
      if (!Number.isInteger(weightGrams) || weightGrams < minimumWeightGrams || weightGrams > 10000000) {
        return ctx.badRequest(`Enter a valid weight of at least ${minimumWeightGrams} grams for ${menuItem.name}`);
      }
    } else if (data.weightGrams != null) {
      return ctx.badRequest(`${menuItem.name} is sold by item, so weight must not be provided`);
    }
    const baseWithVariant = effectiveMenuItemBasePrice(menuItem, order.restaurant) + Number(variant?.priceDelta ?? 0);
    const unitPrice = menuItem.soldByWeight === true
      ? baseWithVariant * Number(weightGrams) / 1000 + modifierTotal
      : baseWithVariant + modifierTotal;
    const taxRate = TAX_CLASS_RATE[menuItem.taxClass ?? 'standard'] ?? TAX_CLASS_RATE.standard;

    ctx.request.body = {
      ...body,
      data: {
        ...data,
        clientRequestId: clientRequestId || null,
        syncRevision: 1,
        order: orderDocumentId,
        menuItem: menuItemDocumentId,
        variant: variantDocumentId ?? null,
        quantity: menuItem.soldByWeight === true ? 1 : Math.max(1, Number(data.quantity ?? 1) || 1),
        weightGrams: weightGrams ?? null,
        weightIsEstimate: menuItem.soldByWeight === true ? data.weightIsEstimate !== false : false,
        unitPrice,
        taxRate,
      },
    };

    return super.create(ctx);
  },

  async update(ctx) {
    const existing = await (strapi as any).documents('api::pos-order-item.pos-order-item').findOne({
      documentId: ctx.params.documentId ?? ctx.params.id,
      populate: {
        menuItem: { fields: ['documentId', 'name', 'soldByWeight', 'minimumWeightGrams', 'basePrice', 'taxClass'], populate: { modifiers: { fields: ['documentId', 'priceDelta'] } } },
        variant: { fields: ['priceDelta'] },
        order: { populate: { restaurant: { fields: ['documentId', 'timezoneId'] } } },
      },
    });

    if (!existing) return ctx.notFound('Order item not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing.order?.restaurant?.documentId ?? '')) {
      return ctx.forbidden();
    }

    const body = ctx.request.body as any;
    const data = body?.data ?? {};
    const baseRevision = Number(body?.baseRevision);
    const currentRevision = Number(existing.syncRevision ?? 1);
    if (Number.isFinite(baseRevision) && baseRevision !== currentRevision) {
      ctx.status = 409;
      ctx.body = {
        error: {
          status: 409,
          name: 'POSSyncConflict',
          message: 'Order item changed on another terminal.',
          details: { entity: 'pos-order-item', documentId: existing.documentId, serverRevision: currentRevision, serverState: existing },
        },
      };
      return;
    }
    if (existing.menuItem?.soldByWeight === true) {
      if (data.quantity !== undefined && Number(data.quantity) !== 1) {
        return ctx.badRequest('Weighed items must stay at quantity 1; update the weight in grams.')
      }
      if (data.weightGrams !== undefined) {
        const weightGrams = Number(data.weightGrams)
        const minimumWeightGrams = Math.max(1, Number(existing.menuItem.minimumWeightGrams) || 1)
        if (!Number.isInteger(weightGrams) || weightGrams < minimumWeightGrams || weightGrams > 10000000) {
          return ctx.badRequest(`Enter a valid weight of at least ${minimumWeightGrams} grams for ${existing.menuItem.name}`)
        }
        const variantPriceDelta = Number(existing.variant?.priceDelta ?? 0)
        const modifierIds = modifierDocumentIds(existing.modifiers)
        const modifierTotal = Array.isArray(existing.modifiers)
          ? existing.modifiers.reduce((sum: number, option: any) => sum + Number(option?.priceDelta ?? 0) * Math.max(1, Number(option?.quantity) || 1), 0)
          : (existing.menuItem?.modifiers ?? [])
              .filter((modifier: any) => modifierIds.includes(String(modifier.documentId)))
              .reduce((sum: number, modifier: any) => sum + Number(modifier.priceDelta ?? 0), 0)
        const unitPrice = (effectiveMenuItemBasePrice(existing.menuItem, existing.order?.restaurant) + variantPriceDelta) * weightGrams / 1000 + modifierTotal
        data.weightGrams = weightGrams
        data.weightIsEstimate = false
        data.unitPrice = unitPrice
      }
      data.quantity = 1
    } else if (data.weightGrams != null) {
      return ctx.badRequest(`${existing.menuItem?.name ?? 'This item'} is sold by item, so weight must not be provided`)
    }
    if (data.quantity !== undefined || data.weightGrams !== undefined) {
      ctx.request.body = {
        ...body,
        data: {
          ...data,
          quantity: Math.max(1, Number(data.quantity) || 1),
        },
      };
    }

    ctx.request.body = {
      ...ctx.request.body,
      data: { ...(ctx.request.body?.data ?? data), syncRevision: currentRevision + 1 },
    };

    return super.update(ctx);
  },

  async delete(ctx) {
    const existing = await strapi.documents('api::pos-order-item.pos-order-item').findOne({
      documentId: ctx.params.documentId ?? ctx.params.id,
      populate: { order: { populate: { restaurant: { fields: ['documentId'] } } } },
    });

    if (!existing) return ctx.notFound('Order item not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing.order?.restaurant?.documentId ?? '')) {
      return ctx.forbidden();
    }

    return super.delete(ctx);
  },
}));
