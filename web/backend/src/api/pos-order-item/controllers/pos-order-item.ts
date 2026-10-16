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
    const unitPrice = effectiveMenuItemBasePrice(menuItem, order.restaurant) + Number(variant?.priceDelta ?? 0) + modifierTotal;
    const taxRate = TAX_CLASS_RATE[menuItem.taxClass ?? 'standard'] ?? TAX_CLASS_RATE.standard;

    ctx.request.body = {
      ...body,
      data: {
        ...data,
        order: orderDocumentId,
        menuItem: menuItemDocumentId,
        variant: variantDocumentId ?? null,
        quantity: Math.max(1, Number(data.quantity ?? 1) || 1),
        unitPrice,
        taxRate,
      },
    };

    return super.create(ctx);
  },

  async update(ctx) {
    const existing = await strapi.documents('api::pos-order-item.pos-order-item').findOne({
      documentId: ctx.params.documentId ?? ctx.params.id,
      populate: { order: { populate: { restaurant: { fields: ['documentId'] } } } },
    });

    if (!existing) return ctx.notFound('Order item not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing.order?.restaurant?.documentId ?? '')) {
      return ctx.forbidden();
    }

    const body = ctx.request.body as any;
    const data = body?.data ?? {};
    if (data.quantity !== undefined) {
      ctx.request.body = {
        ...body,
        data: {
          ...data,
          quantity: Math.max(1, Number(data.quantity) || 1),
        },
      };
    }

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
