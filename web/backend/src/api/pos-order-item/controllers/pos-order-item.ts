import { factories } from '@strapi/strapi';
import crypto from 'node:crypto';
import { effectiveMenuItemBasePrice } from '../../../utils/menuItemPromotion';
import { buildEndOfDayReport } from '../../../utils/posReports';
import { getProductionSettings, productionWeight } from '../../../services/productionAllocator';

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

async function userOwnsRestaurant(strapiInstance: any, userId: number, restaurantDocumentId: string, deviceRestaurantId?: string) {
  if (deviceRestaurantId && deviceRestaurantId !== restaurantDocumentId) return false;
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

function normalizedMatch(value: unknown) {
  return String(value ?? '').trim().toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

async function resolveSelectedOptions(strapiInstance: any, input: unknown, parent: any, restaurantDocumentId: string) {
  if (!Array.isArray(input)) return null;
  const directById = new Map((parent.modifiers ?? []).map((modifier: any) => [String(modifier.documentId), modifier]));
  const childIds = input.map((option: any) => String(option?.menuItemDocumentId ?? '')).filter(Boolean);
  const children: any[] = childIds.length ? await strapiInstance.documents('api::menu-item.menu-item').findMany({
    filters: { documentId: { $in: childIds }, restaurant: { documentId: { $eq: restaurantDocumentId } }, orderRole: { $eq: 'child_only' }, deleted: { $ne: true } },
    fields: ['documentId', 'name', 'basePrice', 'isAvailable', 'extraAppliesToCategories', 'extraAppliesToItems'],
    pagination: { pageSize: 100 },
  }) : [];
  const childById = new Map(children.map((child) => [String(child.documentId), child]));
  const parentCategories = [parent.category?.documentId, parent.category?.name].map(normalizedMatch);
  const parentItems = [parent.documentId, parent.name].map(normalizedMatch);
  const sanitized: any[] = [];
  for (const raw of input) {
    const quantity = Math.max(1, Math.min(99, Number(raw?.quantity) || 1));
    const direct = directById.get(String(raw?.documentId ?? '')) as any;
    if (direct) {
      sanitized.push({ documentId: direct.documentId, name: String(raw?.name || direct.name), group: raw?.group || undefined, priceDelta: Number(direct.priceDelta ?? 0), quantity, notes: String(raw?.notes ?? '').slice(0, 200), requiresNote: raw?.requiresNote === true });
      continue;
    }
    const child = childById.get(String(raw?.menuItemDocumentId ?? '')) as any;
    if (!child || child.isAvailable === false) throw new Error('One or more extras are unavailable');
    const applies = (child.extraAppliesToCategories ?? []).some((target: any) => parentCategories.includes(normalizedMatch(target)))
      || (child.extraAppliesToItems ?? []).some((target: any) => parentItems.includes(normalizedMatch(target)));
    if (!applies) throw new Error(`${child.name} does not apply to ${parent.name}`);
    sanitized.push({ menuItemDocumentId: child.documentId, name: child.name, priceDelta: Number(child.basePrice ?? 0), quantity, notes: String(raw?.notes ?? '').slice(0, 200) });
  }
  return sanitized;
}

function selectedOptionsTotal(options: any[] | null) {
  return (options ?? []).reduce((sum, option) => sum + Number(option?.priceDelta ?? 0) * Math.max(1, Number(option?.quantity) || 1), 0);
}

async function refreshClosedDaySummary(strapiInstance: any, order: any) {
  if (!order?.daySessionId) return;
  const session = await strapiInstance.documents('api::pos-day-session.pos-day-session').findOne({ documentId: order.daySessionId });
  if (session?.status !== 'closed') return;
  const orders = await strapiInstance.documents('api::pos-order.pos-order').findMany({ filters: { restaurant: { documentId: { $eq: order.restaurant.documentId } }, daySessionId: { $eq: session.documentId } }, populate: { orderItems: true, payments: true }, pagination: { pageSize: 10000 } });
  await strapiInstance.documents('api::pos-day-session.pos-day-session').update({ documentId: session.documentId, data: { salesSummary: buildEndOfDayReport(orders ?? [], session.date) } as any });
}

function configuredCapacityWeight(settings: any, menuItemDocumentId: string, variantDocumentId?: string | null) {
  const configured = (variantDocumentId && settings?.variantWeights?.[variantDocumentId]) ?? settings?.itemWeights?.[menuItemDocumentId];
  // Weighted slot mode counts ordinary menu items as one unit unless the
  // operator explicitly configured another weight (including zero).
  if (configured == null) {
    const fallback = Number(settings?.defaultItemWeight);
    return Math.max(0, Number.isFinite(fallback) && fallback > 0 ? fallback : 1);
  }
  return Math.max(0, Number(configured) || 0);
}

async function weightedSlotUsage(strapiInstance: any, order: any, settings: any) {
  if (!order?.slotKey || !order?.terminalId) return 0;
  const orders = await strapiInstance.documents('api::pos-order.pos-order').findMany({
    filters: { terminalId: { $eq: order.terminalId }, slotKey: { $eq: order.slotKey }, status: { $notIn: ['voided'] } },
    populate: { orderItems: { populate: { menuItem: { fields: ['documentId'] }, variant: { fields: ['documentId'] } } } },
    pagination: { pageSize: 1000 },
  });
  return (orders ?? []).reduce((total: number, slotOrder: any) => total + (slotOrder.orderItems ?? [])
    .filter((item: any) => item.status !== 'voided')
    .reduce((sum: number, item: any) => sum + configuredCapacityWeight(settings, item.menuItem?.documentId, item.variant?.documentId) * Math.max(1, Number(item.quantity) || 1), 0), 0);
}

function slotDateTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function slotKeyAfter(baseSlotKey: string, offset: number, intervalMinutes: number) {
  const [datePart, timePart] = String(baseSlotKey).split('|');
  const wallClock = new Date(`${datePart}T${timePart}:00Z`);
  if (!datePart || !timePart || !Number.isFinite(wallClock.getTime())) return String(baseSlotKey);
  wallClock.setUTCMinutes(wallClock.getUTCMinutes() + offset * intervalMinutes);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${wallClock.toISOString().slice(0, 10)}|${pad(wallClock.getUTCHours())}:${pad(wallClock.getUTCMinutes())}`;
}

function slotLabelForKey(slotKey: string) {
  const timePart = String(slotKey).split('|')[1] ?? '';
  const [hours, minutes] = timePart.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return timePart;
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  return `${String(displayHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

async function findSplitPlan(strapiInstance: any, order: any, settings: any, weight: number, quantity: number) {
  if (!order?.slotKey || settings?.capacityMode !== 'weighted_items' || settings?.allowOverbooking === true) return null;
  // Older linked devices may not have a persisted defaultCapacity even though
  // the POS UI uses the standard ten-unit slot. Keep the allocator and the UI
  // on the same default so an otherwise valid later slot is not reported as
  // having zero capacity.
  const capacity = (key: string) => Math.max(0, Number(settings.capacityOverrides?.[key] ?? settings.defaultCapacity) || 10);
  const interval = Math.max(1, Number(settings.intervalMinutes) || 15);
  const start = slotDateTime(order.slotStartAt);
  const end = slotDateTime(order.slotEndAt);
  if (!start || !end || end <= start || weight <= 0) return null;

  const parts: { order: any; quantity: number; slotKey: string; slotStartAt: string; slotEndAt: string; slotLabel: string }[] = [];
  let remaining = quantity;
  let cursor = start;
  for (let index = 0; remaining > 0 && index < 96; index += 1) {
    const slotStart = new Date(cursor);
    const slotEnd = new Date(slotStart.getTime() + interval * 60_000);
    const key = index === 0 ? String(order.slotKey) : slotKeyAfter(String(order.slotKey), index, interval);
    const slotOrder = index === 0 ? order : { ...order, slotKey: key };
    const used = await weightedSlotUsage(strapiInstance, slotOrder, settings);
    const availableUnits = Math.max(0, capacity(key) - used);
    const availableQuantity = Math.floor((availableUnits + 0.0001) / weight);
    const partQuantity = Math.min(remaining, availableQuantity);
    if (partQuantity > 0) {
      parts.push({
        order: index === 0 ? order : null,
        quantity: partQuantity,
        slotKey: key,
        slotStartAt: slotStart.toISOString(),
        slotEndAt: slotEnd.toISOString(),
        slotLabel: slotLabelForKey(key),
      });
      remaining -= partQuantity;
    }
    cursor = slotEnd;
  }
  // A single part can still be a real split when the current slot is full:
  // the item belongs entirely to the next available slot.
  return remaining > 0 || (parts.length <= 1 && parts[0]?.order === order) ? null : parts;
}

export default factories.createCoreController('api::pos-order-item.pos-order-item', ({ strapi }) => ({
  async create(ctx) {
    if (ctx.state.posDevice && Array.isArray(ctx.state.posDevice.cashierPermissions) && !ctx.state.posDevice.cashierPermissions.includes('orders.edit')) return ctx.forbidden('This POS cannot edit orders.');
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
        if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing[0].order?.restaurant?.documentId ?? '', ctx.state.posDevice?.restaurantId)) return ctx.forbidden();
        return ctx.send({ data: existing[0] });
      }
    }

    if (!orderDocumentId) return ctx.badRequest('order is required');
    if (!menuItemDocumentId) return ctx.badRequest('menuItem is required');

    const order: any = await strapi.documents('api::pos-order.pos-order').findOne({
      documentId: orderDocumentId,
      populate: { restaurant: { fields: ['documentId', 'timezoneId', 'productionSettings'] } } as any,
    });

    if (!order) return ctx.notFound('Order not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, order.restaurant?.documentId ?? '', ctx.state.posDevice?.restaurantId)) {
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
      populate: { variants: true, modifiers: true, category: true },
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

    const requestedQuantity = menuItem.soldByWeight === true ? 1 : Math.max(1, Number(data.quantity ?? 1) || 1);
    const sharedProduction = getProductionSettings(order.restaurant);
    if (sharedProduction && order.slotKey && order.slotStartAt && order.slotEndAt && sharedProduction.allowOverbooking !== true) {
      const allocations = await (strapi as any).documents('api::production-allocation.production-allocation').findMany({
        filters: {
          restaurant: { documentId: { $eq: order.restaurant.documentId } },
          productionDestinationKey: { $eq: sharedProduction.destinationKey },
          slotKey: { $eq: String(order.slotKey) },
          status: { $in: ['planned', 'preparing', 'partially_prepared', 'prepared', 'ready'] },
        },
        fields: ['capacityUnits'], populate: { posOrder: { fields: ['documentId'] } }, pagination: { pageSize: 10000 },
      });
      const used = (allocations ?? []).reduce((sum: number, allocation: any) => sum + Number(allocation.capacityUnits ?? 0), 0);
      const unitWeight = productionWeight({ menuItemDocumentId, variantDocumentId, quantity: requestedQuantity, weightGrams: data.weightGrams }, menuItem, sharedProduction);
      const existingOrderAllocation = (allocations ?? []).find((allocation: any) => allocation.posOrder?.documentId === orderDocumentId);
      const available = Number(sharedProduction.capacityPerSlot ?? 0) - used + Number(existingOrderAllocation?.capacityUnits ?? 0);
      if (unitWeight * requestedQuantity > available + 0.0001) return ctx.conflict(`This production slot only has ${Math.max(0, available)} capacity units left.`);
    }
    const slotSettings = ctx.state.posDevice?.slotSettings ?? {};

    let resolvedOptions: any[] | null = null;
    try { resolvedOptions = await resolveSelectedOptions(strapi, data.modifiers, menuItem, order.restaurant.documentId); }
    catch (error: any) { return ctx.badRequest(error.message); }
    const selectedModifierDocumentIds = resolvedOptions ? [] : modifierDocumentIds(data.modifiers);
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
    const modifierTotal = resolvedOptions ? selectedOptionsTotal(resolvedOptions) : modifiers.reduce((sum: number, modifier: any) => sum + Number(modifier.priceDelta ?? 0), 0);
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

    const capacityWeight = configuredCapacityWeight(slotSettings, menuItemDocumentId, variantDocumentId);
    const splitPlan = order.slotKey && ctx.state.posDevice?.posType === 'slot_driven'
      ? await findSplitPlan(strapi, order, slotSettings, capacityWeight, requestedQuantity)
      : null;
    if (order.slotKey && ctx.state.posDevice?.posType === 'slot_driven' && slotSettings.capacityMode === 'weighted_items' && !slotSettings.allowOverbooking && !splitPlan) {
      const capacity = Math.max(0, Number(slotSettings.capacityOverrides?.[order.slotKey] ?? slotSettings.defaultCapacity) || 10);
      const used = await weightedSlotUsage(strapi, order, slotSettings);
      const added = capacityWeight * requestedQuantity;
      if (used + added > capacity + 0.0001) return ctx.conflict(`This slot only has ${Math.max(0, capacity - used)} ${String(slotSettings.capacityUnitLabel || 'units')} left and no later slot has enough capacity.`);
    }

    const parts = splitPlan ?? [{ order, quantity: requestedQuantity, slotKey: order.slotKey, slotStartAt: order.slotStartAt, slotEndAt: order.slotEndAt, slotLabel: order.slotLabel }];
    let splitGroupId: string | null = null;
    if (splitPlan) {
      splitGroupId = order.splitGroupId ?? null;
      if (!splitGroupId) {
        const existingSplitOrders: any[] = await strapi.documents('api::pos-order.pos-order').findMany({
          filters: { splitParentDocumentId: { $eq: order.documentId }, status: { $notIn: ['voided'] } } as any,
          fields: ['splitGroupId'] as any, pagination: { pageSize: 10 },
        });
        splitGroupId = existingSplitOrders.find((entry: any) => entry.splitGroupId)?.splitGroupId ?? null;
      }
      splitGroupId ??= `split-${crypto.randomUUID()}`;
    }
    const firstPartBelongsToParent = !splitPlan || parts[0]?.order === order;
    const splitPartCount = splitPlan ? parts.length + (firstPartBelongsToParent ? 0 : 1) : 1;
    if (splitGroupId) {
      await strapi.documents('api::pos-order.pos-order').update({ documentId: orderDocumentId, data: { splitGroupId, splitPartNumber: 1, splitPartCount } as any });
    }

    ctx.request.body = {
      ...body,
      data: {
        ...data,
        clientRequestId: clientRequestId || null,
        syncRevision: 1,
        order: orderDocumentId,
        menuItem: menuItemDocumentId,
        variant: variantDocumentId ?? null,
        quantity: parts[0].quantity,
        weightGrams: weightGrams ?? null,
        weightIsEstimate: menuItem.soldByWeight === true ? data.weightIsEstimate !== false : false,
        unitPrice,
        taxRate,
        modifiers: resolvedOptions ?? data.modifiers ?? null,
      },
    };

    let result: any = null;
    const createdItems: any[] = [];
    const splitOrderIds = firstPartBelongsToParent ? [orderDocumentId] : [orderDocumentId];
    if (firstPartBelongsToParent) {
      result = await super.create(ctx);
      createdItems.push(result?.data ?? result);
    }
    if (splitPlan) {
      const firstChildIndex = firstPartBelongsToParent ? 1 : 0;
      for (let index = firstChildIndex; index < parts.length; index += 1) {
        const part = parts[index];
        const partNumber = firstPartBelongsToParent ? index + 1 : index + 2;
        const existingChildren: any[] = await strapi.documents('api::pos-order.pos-order').findMany({
          filters: { splitGroupId: { $eq: splitGroupId }, splitPartNumber: { $eq: partNumber } } as any,
          populate: { orderItems: true }, pagination: { pageSize: 1 },
        });
        const child = existingChildren[0] ?? await strapi.documents('api::pos-order.pos-order').create({ data: {
            bookosId: `pord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            status: 'open', covers: order.covers, notes: order.notes ?? null, openedAt: order.openedAt,
            orderNumber: null, orderNumberDate: null, orderLabel: null, daySessionId: order.daySessionId,
            serviceMode: order.serviceMode, terminalId: order.terminalId, terminalName: order.terminalName,
            staffId: order.staffId, staffName: order.staffName, slotKey: part.slotKey, slotStartAt: part.slotStartAt,
            slotEndAt: part.slotEndAt, slotLabel: part.slotLabel, restaurant: order.restaurant.documentId,
            table: order.table?.documentId ?? null, booking: order.booking?.documentId ?? null,
            splitGroupId, splitParentDocumentId: order.documentId, splitPartNumber: partNumber, splitPartCount,
          } as any });
        splitOrderIds.push(child.documentId);
        const childRequestId = clientRequestId ? `${clientRequestId}:split:${partNumber}` : null;
        if (childRequestId && (child.orderItems ?? []).some((item: any) => item.clientRequestId === childRequestId)) continue;
        const childBody = { ...ctx.request.body, data: { ...ctx.request.body.data, order: child.documentId, quantity: part.quantity, clientRequestId: childRequestId } };
        try {
          ctx.request.body = childBody;
          const childResult = await super.create(ctx);
          createdItems.push(childResult?.data ?? childResult);
        } catch (error) {
          if (!existingChildren[0]) await strapi.documents('api::pos-order.pos-order').delete({ documentId: child.documentId });
          throw error;
        }
      }
    }
    await refreshClosedDaySummary(strapi, order);
    return splitPlan ? ctx.send({ data: createdItems[0], split: { groupId: splitGroupId, parts: parts.map((part, index) => ({ partNumber: firstPartBelongsToParent ? index + 1 : index + 2, partCount: splitPartCount, quantity: part.quantity, slotKey: part.slotKey, orderDocumentId: splitOrderIds[firstPartBelongsToParent ? index : index + 1] })) } }) : result;
  },

  async update(ctx) {
    if (ctx.state.posDevice && Array.isArray(ctx.state.posDevice.cashierPermissions) && !ctx.state.posDevice.cashierPermissions.includes('orders.edit')) return ctx.forbidden('This POS cannot edit orders.');
    const existing = await (strapi as any).documents('api::pos-order-item.pos-order-item').findOne({
      documentId: ctx.params.documentId ?? ctx.params.id,
      populate: {
        menuItem: { fields: ['documentId', 'name', 'soldByWeight', 'minimumWeightGrams', 'basePrice', 'taxClass', 'promotionRules'], populate: { modifiers: true, category: true } },
        variant: { fields: ['priceDelta'] },
        order: { populate: { restaurant: { fields: ['documentId', 'timezoneId'] } } },
      },
    });

    if (!existing) return ctx.notFound('Order item not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing.order?.restaurant?.documentId ?? '', ctx.state.posDevice?.restaurantId)) {
      return ctx.forbidden();
    }
    if (['paid', 'voided', 'closed'].includes(existing.order?.status)) {
      return ctx.badRequest(`Cannot modify an item on an order with status '${existing.order?.status}'`);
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
    if (data.modifiers !== undefined) {
      try {
        const options = await resolveSelectedOptions(strapi, data.modifiers, existing.menuItem, existing.order.restaurant.documentId);
        if (options) {
          data.modifiers = options;
          const variantPriceDelta = Number(existing.variant?.priceDelta ?? 0);
          const base = effectiveMenuItemBasePrice(existing.menuItem, existing.order?.restaurant) + variantPriceDelta;
          data.unitPrice = base * (existing.menuItem?.soldByWeight === true ? Number(data.weightGrams ?? existing.weightGrams) / 1000 : 1) + selectedOptionsTotal(options);
        }
      } catch (error: any) { return ctx.badRequest(error.message); }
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
      const slotSettings = ctx.state.posDevice?.slotSettings ?? {};
      const nextQuantity = Math.max(1, Number(data.quantity ?? existing.quantity) || 1);
      if (existing.order?.slotKey && ctx.state.posDevice?.posType === 'slot_driven' && slotSettings.capacityMode === 'weighted_items' && slotSettings.allowOverbooking !== true && nextQuantity > Number(existing.quantity)) {
        const capacity = Math.max(0, Number(slotSettings.capacityOverrides?.[existing.order.slotKey] ?? slotSettings.defaultCapacity) || 0);
        const used = await weightedSlotUsage(strapi, existing.order, slotSettings);
        const added = configuredCapacityWeight(slotSettings, existing.menuItem?.documentId, existing.variant?.documentId) * (nextQuantity - Number(existing.quantity));
        if (used + added > capacity + 0.0001) return ctx.conflict(`This slot only has ${Math.max(0, capacity - used)} ${String(slotSettings.capacityUnitLabel || 'units')} left.`);
      }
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
    if (ctx.state.posDevice && Array.isArray(ctx.state.posDevice.cashierPermissions) && !ctx.state.posDevice.cashierPermissions.includes('orders.edit')) return ctx.forbidden('This POS cannot edit orders.');
    const existing = await strapi.documents('api::pos-order-item.pos-order-item').findOne({
      documentId: ctx.params.documentId ?? ctx.params.id,
      populate: { order: { populate: { restaurant: { fields: ['documentId'] } } } },
    });

    if (!existing) return ctx.notFound('Order item not found');
    if (!await userOwnsRestaurant(strapi, ctx.state.user.id, existing.order?.restaurant?.documentId ?? '', ctx.state.posDevice?.restaurantId)) {
      return ctx.forbidden();
    }

    if (['paid', 'voided', 'closed'].includes(existing.order?.status)) {
      return ctx.badRequest(`Cannot cancel an item on an order with status '${existing.order?.status}'`);
    }
    const updated = await strapi.documents('api::pos-order-item.pos-order-item').update({
      documentId: existing.documentId,
      data: { status: 'voided', syncRevision: Number((existing as any).syncRevision ?? 1) + 1 },
    });
    return ctx.send({ data: updated });
  },
}));
