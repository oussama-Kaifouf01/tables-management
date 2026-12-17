type ProductionItem = {
  menuItemDocumentId: string;
  variantDocumentId?: string | null;
  quantity?: number;
  weightGrams?: number | null;
};

type ProductionSettings = {
  enabled?: boolean;
  destinationKey?: string;
  intervalMinutes?: number;
  capacityPerSlot?: number;
  startTime?: string;
  endTime?: string;
  preparationMinutes?: number;
  packagingMinutes?: number;
  allowOverbooking?: boolean;
  itemWeights?: Record<string, number>;
  variantWeights?: Record<string, number>;
};

type Slot = {
  key: string;
  startAt: string;
  endAt: string;
  capacity: number;
  used: number;
  remaining: number;
};

export type PlannedProductionAllocation = Slot & {
  allocatedItems: Array<{ menuItemDocumentId: string; variantDocumentId?: string | null; quantity: number; capacityUnits: number }>;
  allocationIndex: number;
  allocationCount: number;
};

const ACTIVE_STATUSES = ['planned', 'preparing', 'partially_prepared', 'prepared', 'ready'];

function numberOr(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseTime(value: unknown, fallback: number) {
  const match = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes <= 1439 ? minutes : fallback;
}

function formatTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function localDateTimeToUtc(date: string, time: string, timezoneId?: string | null) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null;
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let result = new Date(target);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezoneId || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = formatter.formatToParts(result);
    const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
    const observed = Date.UTC(Number(part('year')), Number(part('month')) - 1, Number(part('day')), Number(part('hour')), Number(part('minute')), Number(part('second')));
    const difference = target - observed;
    if (!difference) break;
    result = new Date(result.getTime() + difference);
  }
  return result;
}

function operationalDate(date: string, startMinutes: number, endMinutes: number) {
  // A schedule crossing midnight belongs to the day on which production began.
  // The caller supplies the requested calendar date; this keeps the key stable
  // for all slots generated from that operating period.
  return endMinutes <= startMinutes ? date : date;
}

export function getProductionSettings(restaurant: any): ProductionSettings | null {
  const settings = restaurant?.productionSettings;
  if (!settings || settings.enabled !== true) return null;
  const capacity = numberOr(settings.capacityPerSlot, 0);
  const interval = numberOr(settings.intervalMinutes, 15);
  if (capacity <= 0 || interval <= 0) return null;
  return {
    ...settings,
    destinationKey: String(settings.destinationKey || 'default').trim() || 'default',
    capacityPerSlot: capacity,
    intervalMinutes: interval,
    preparationMinutes: Math.max(0, numberOr(settings.preparationMinutes, 0)),
    packagingMinutes: Math.max(0, numberOr(settings.packagingMinutes, 0)),
  };
}

export function productionWeight(item: ProductionItem, menuItem: any, settings: ProductionSettings) {
  const variantKey = String(item.variantDocumentId ?? '').trim();
  const itemKey = String(item.menuItemDocumentId ?? '').trim();
  const configured = variantKey && settings.variantWeights?.[variantKey] != null
    ? settings.variantWeights[variantKey]
    : settings.itemWeights?.[itemKey];
  if (configured != null) return Math.max(0, numberOr(configured, 0));
  if (menuItem?.productionWeight != null) return Math.max(0, numberOr(menuItem.productionWeight, 0));
  return menuItem?.soldByWeight === true
    ? Math.max(0, numberOr(item.weightGrams, 0) / 1000)
    : 1;
}

export async function calculateProductionWeights(strapi: any, restaurantDocumentId: string, items: ProductionItem[], settings: ProductionSettings) {
  const menuIds = [...new Set(items.map((item) => String(item.menuItemDocumentId).trim()).filter(Boolean))];
  const menuItems = await strapi.documents('api::menu-item.menu-item').findMany({
    filters: { restaurant: { documentId: { $eq: restaurantDocumentId } }, documentId: { $in: menuIds } },
    fields: ['documentId', 'soldByWeight', 'productionWeight'],
    pagination: { pageSize: Math.max(menuIds.length, 1) },
  });
  const byId = new Map((menuItems ?? []).map((item: any) => [String(item.documentId), item]));
  return items.map((item) => ({
    ...item,
    quantity: Math.max(1, Number(item.quantity) || 1),
    capacityUnits: productionWeight(item, byId.get(String(item.menuItemDocumentId)), settings) * Math.max(1, Number(item.quantity) || 1),
  }));
}

export function generateProductionSlots(date: string, timezoneId: string | null | undefined, settings: ProductionSettings): Slot[] {
  const interval = Number(settings.intervalMinutes);
  const start = parseTime(settings.startTime, 0);
  const configuredEnd = parseTime(settings.endTime, 24 * 60 - interval);
  const end = configuredEnd <= start ? configuredEnd + 24 * 60 : configuredEnd;
  const slots: Slot[] = [];
  for (let minute = start; minute < end; minute += interval) {
    const startDayOffset = Math.floor(minute / (24 * 60));
    const endMinute = minute + interval;
    const startDate = new Date(`${date}T00:00:00.000Z`);
    startDate.setUTCDate(startDate.getUTCDate() + startDayOffset);
    const localStart = `${startDate.toISOString().slice(0, 10)}T${formatTime(minute % (24 * 60))}`;
    const endDate = new Date(startDate);
    if (endMinute >= 24 * 60) endDate.setUTCDate(endDate.getUTCDate() + 1);
    const localEnd = `${endDate.toISOString().slice(0, 10)}T${formatTime(endMinute % (24 * 60))}`;
    const startAt = localDateTimeToUtc(localStart.slice(0, 10), localStart.slice(11), timezoneId);
    const endAt = localDateTimeToUtc(localEnd.slice(0, 10), localEnd.slice(11), timezoneId);
    if (!startAt || !endAt) continue;
    // Keep the persisted key identical to the existing slot-driven POS key.
    slots.push({ key: `${date}|${formatTime(minute % (24 * 60))}`, startAt: startAt.toISOString(), endAt: endAt.toISOString(), capacity: Number(settings.capacityPerSlot), used: 0, remaining: Number(settings.capacityPerSlot) });
  }
  return slots;
}

export async function getProductionAvailability(strapi: any, restaurant: any, args: { date: string; time?: string | null; items?: ProductionItem[] }) {
  const settings = getProductionSettings(restaurant);
  if (!settings) return null;
  const slots = generateProductionSlots(args.date, restaurant.timezoneId, settings);
  const allocations = await strapi.documents('api::production-allocation.production-allocation').findMany({
    filters: {
      restaurant: { documentId: { $eq: restaurant.documentId } },
      productionDestinationKey: { $eq: settings.destinationKey },
      operationalBusinessDate: { $eq: operationalDate(args.date, parseTime(settings.startTime, 0), parseTime(settings.endTime, 24 * 60)) },
      status: { $in: ACTIVE_STATUSES },
    },
    fields: ['slotKey', 'capacityUnits'],
    pagination: { pageSize: 10000 },
  });
  const usage = new Map<string, number>();
  for (const allocation of allocations ?? []) usage.set(String(allocation.slotKey), (usage.get(String(allocation.slotKey)) ?? 0) + numberOr(allocation.capacityUnits, 0));
  for (const slot of slots) {
    slot.used = usage.get(slot.key) ?? 0;
    slot.remaining = Math.max(0, slot.capacity - slot.used);
  }
  const weightedItems = args.items?.length ? await calculateProductionWeights(strapi, restaurant.documentId, args.items, settings) : [];
  const requiredCapacity = weightedItems.reduce((sum, item: any) => sum + item.capacityUnits, 0);
  const requested = args.time ? localDateTimeToUtc(args.date, args.time, restaurant.timezoneId)?.getTime() ?? null : null;
  const candidates = slots.filter((slot) => !requested || new Date(slot.endAt).getTime() <= requested);
  return {
    enabled: true,
    destinationKey: settings.destinationKey,
    requiredCapacity,
    slots,
    feasible: !requiredCapacity || candidates.reduce((sum, slot) => sum + slot.remaining, 0) >= requiredCapacity || settings.allowOverbooking === true,
    earliestAvailableAt: candidates.find((slot) => slot.remaining > 0)?.startAt ?? null,
  };
}

/**
 * Plans complete item quantities into shared slots. Items are never split
 * between slots. The result is only a plan; callers must run it again during
 * order creation before persisting allocations.
 */
export async function planProductionAllocations(
  strapi: any,
  restaurant: any,
  args: { date: string; time?: string | null; items: ProductionItem[]; asap?: boolean },
) {
  const settings = getProductionSettings(restaurant);
  if (!settings) return null;
  const weightedItems = await calculateProductionWeights(strapi, restaurant.documentId, args.items, settings);
  const availability = await getProductionAvailability(strapi, restaurant, args);
  if (!availability) return null;

  const requestedAt = args.time ? localDateTimeToUtc(args.date, args.time, restaurant.timezoneId)?.getTime() ?? null : null;
  const slots = availability.slots
    .filter((slot: Slot) => !requestedAt || new Date(slot.endAt).getTime() <= requestedAt)
    .filter((slot: Slot) => args.asap ? new Date(slot.endAt).getTime() >= Date.now() : true)
    .map((slot: Slot) => ({ ...slot }));

  const planned: PlannedProductionAllocation[] = [];
  const orderedItems = args.asap ? weightedItems : [...weightedItems].reverse();
  for (const item of orderedItems as any[]) {
    let remaining = Number(item.quantity) || 1;
    const unitWeight = item.capacityUnits / remaining;
    while (remaining > 0) {
      const slot = args.asap
        ? slots.find((candidate: Slot) => candidate.remaining + 0.0001 >= unitWeight)
        : [...slots].reverse().find((candidate: Slot) => candidate.remaining + 0.0001 >= unitWeight);
      if (!slot) return { feasible: false, reason: 'insufficient_capacity', requiredCapacity: availability.requiredCapacity, allocations: [] };
      slot.used += unitWeight;
      slot.remaining = Math.max(0, slot.capacity - slot.used);
      const existing = planned.find((allocation) => allocation.key === slot.key);
      if (existing) {
        existing.allocatedItems.push({ menuItemDocumentId: item.menuItemDocumentId, variantDocumentId: item.variantDocumentId ?? null, quantity: 1, capacityUnits: unitWeight });
      } else {
        planned.push({ ...slot, allocatedItems: [{ menuItemDocumentId: item.menuItemDocumentId, variantDocumentId: item.variantDocumentId ?? null, quantity: 1, capacityUnits: unitWeight }], allocationIndex: 0, allocationCount: 0 });
      }
      remaining -= 1;
    }
  }

  planned.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  planned.forEach((allocation, index) => { allocation.allocationIndex = index + 1; allocation.allocationCount = planned.length; });
  return {
    feasible: true,
    destinationKey: settings.destinationKey,
    requiredCapacity: availability.requiredCapacity,
    estimatedReadyAt: planned.length ? planned[planned.length - 1].endAt : null,
    allocations: planned,
  };
}

export async function persistProductionAllocations(
  strapi: any,
  restaurant: any,
  order: { documentId: string },
  plan: Awaited<ReturnType<typeof planProductionAllocations>>,
) {
  if (!plan?.feasible || !plan.allocations?.length) return [];
  const created = [];
  for (const allocation of plan.allocations) {
    created.push(await strapi.documents('api::production-allocation.production-allocation').create({
      data: {
        restaurant: restaurant.documentId,
        customerOrder: order.documentId,
        productionDestinationKey: plan.destinationKey,
        targetPosDeviceId: (order as any).source === 'she_answers' ? (restaurant as any).sheAnswersTargetPosDeviceId ?? null : null,
        operationalBusinessDate: allocation.key.slice(0, 10),
        slotKey: allocation.key,
        slotStartAt: allocation.startAt,
        slotEndAt: allocation.endAt,
        allocatedItems: allocation.allocatedItems,
        capacityUnits: allocation.allocatedItems.reduce((sum, item) => sum + item.capacityUnits, 0),
        status: 'planned',
      },
    }));
  }
  return created;
}

export async function reallocateCustomerOrderProduction(strapi: any, customerOrderDocumentId: string) {
  const order = await strapi.documents('api::customer-order.customer-order').findOne({
    documentId: customerOrderDocumentId,
    populate: {
      restaurant: { fields: ['documentId', 'timezoneId', 'productionSettings'] },
      preOrderItems: { populate: { menuItem: { fields: ['documentId'] }, variant: { fields: ['documentId'] } } },
    },
  });
  const settings = getProductionSettings(order?.restaurant);
  if (!order || !settings || !order.date || !order.time) return { changed: false, reason: 'production_disabled' };
  const existing = await strapi.documents('api::production-allocation.production-allocation').findMany({
    filters: { customerOrder: { documentId: { $eq: customerOrderDocumentId } }, status: { $in: ACTIVE_STATUSES } },
    fields: ['documentId', 'status'], pagination: { pageSize: 100 },
  });
  if ((existing ?? []).some((allocation: any) => ['preparing', 'partially_prepared', 'prepared', 'ready'].includes(String(allocation.status)))) {
    return { changed: false, reason: 'production_started' };
  }
  const items = (order.preOrderItems ?? []).map((item: any) => ({
    menuItemDocumentId: item.menuItem?.documentId,
    variantDocumentId: item.variant?.documentId ?? null,
    quantity: item.quantity,
    weightGrams: item.weightGrams,
  })).filter((item: any) => item.menuItemDocumentId);
  const plan = await planProductionAllocations(strapi, order.restaurant, {
    date: String(order.date).slice(0, 10), time: order.time, items, asap: order.asap === true,
  });
  if (!plan?.feasible) return { changed: false, reason: 'insufficient_capacity' };
  for (const allocation of existing ?? []) {
    await strapi.documents('api::production-allocation.production-allocation').update({ documentId: allocation.documentId, data: { status: 'cancelled' } });
  }
  await persistProductionAllocations(strapi, order.restaurant, order, plan);
  const io = (strapi as any).io;
  if (io) io.emit('production:changed', { customerOrderDocumentId });
  return { changed: true, plan };
}
