import { captureCallerIdentity } from '../../../services/sheAnswersCallerIdentity';
import { PLAN_LIMITS, getMonthlyBookingCounts, type Plan } from '../../../utils/planLimits';
import { getEffectiveAsapAvailability } from '../../../utils/asapAvailability';
import { notifyOrderEvent, notifyOrderFailed } from '../../../services/ntfy';
import {
  createRevolutOrder,
  getRestaurantRevolutConfig,
  getRevolutCheckoutUrl,
  getRevolutOrderId,
  getRevolutOrderToken,
} from '../../../services/revolutMerchant';
import { refreshRevolutOrderPaymentStatus } from '../../../services/revolutOrderReconciliation';
import {
  createStripeCheckoutSession,
  getRestaurantStripeConfig,
  getStripePlatformStatus,
  getStripePublishableKey,
  retrieveStripeCheckoutSession,
  verifyStripeWebhookSignature,
  type StripeMode,
} from '../../../services/stripeConnect';
import { processStripeWebhookEvent } from '../../../services/stripeWebhook';
import { publishOrderCreated } from '../../customer-order/content-types/customer-order/lifecycles';
import { getProductionAvailability, persistProductionAllocations, planProductionAllocations } from '../../../services/productionAllocator';
import { geocodeDeliveryAddress } from '../../../services/deliveryAddressValidation';
import { formatDeliveryStreetAlternative, matchDeliveryStreetRegistry, resolveDeliveryLocality } from '../../../services/deliveryStreetRegistry';
import { findDeliveryZone, getDeliveryZones, normalizeDeliveryZoneText } from '../../../utils/deliveryZones';
import { getDeliveryDistanceMinimumOrder } from '../../../utils/deliveryDistanceMinimums';
import { calculateDistanceDeliveryFee, type DeliveryFeeRoundingMode } from '../../../utils/deliveryFee';
type OpeningHourSchedule = 'booking' | 'order' | 'delivery';
type Coordinates = { latitude: number; longitude: number };

const ROAD_DISTANCE_FACTOR = 1.25;
const DA_SANDO_SLUG = 'da-sando';
const LAMALFITANA_SLUG = 'lamalfitana';

function getMarketplaceUrl() {
  return (process.env.MARKETPLACE_URL || 'https://sheanswers.com').replace(/\/+$/, '');
}

function isDaSandoSlug(slug: unknown): boolean {
  return String(slug ?? '').trim().toLowerCase() === DA_SANDO_SLUG;
}

function isLamalfitanaSlug(slug: unknown): boolean {
  return String(slug ?? '').trim().toLowerCase() === LAMALFITANA_SLUG;
}

async function nextDaSandoPhoneOrderNumber(strapiInstance: any, restaurantDocumentId: string) {
  const store = strapiInstance.store({ type: 'plugin', name: 'users-permissions' });
  const key = `da_sando_phone_order_counter:${restaurantDocumentId}`;
  const value = await store.get({ key });
  const lastNumber = typeof value === 'number'
    ? value
    : Number((value as any)?.lastNumber ?? 0);
  const nextNumber = Number.isFinite(lastNumber) && lastNumber >= 1 && lastNumber < 99
    ? lastNumber + 1
    : 1;

  await store.set({
    key,
    value: {
      lastNumber: nextNumber,
      updatedAt: new Date().toISOString(),
    },
  });

  return {
    number: nextNumber,
    label: `Order ${nextNumber}`,
  };
}

function getPublicAssetBase(ctx: any) {
  return String(process.env.STRAPI_PUBLIC_URL || `${ctx.request.protocol}://${ctx.request.host}`).replace(/\/+$/, '');
}

function toPublicImageUrl(imageUrl: unknown, publicBase: string) {
  const value = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  if (!value) return null;
  if (/^(https?:|data:)/i.test(value)) return value;
  return value.startsWith('/') ? `${publicBase}${value}` : value;
}

const DEMORES_MENU_IMAGES = {
  categories: {
    bibite: '/demo-menu/demores-category-bibite.svg',
    kebab: '/demo-menu/demores-category-kebab.svg',
    pizze: '/demo-menu/demores-category-pizze.svg',
    rosticceria: '/demo-menu/demores-category-rosticceria.svg',
  },
  items: {
    bibite: '/demo-menu/demores-item-drink.svg',
    kebab: '/demo-menu/demores-item-kebab.svg',
    pizze: '/demo-menu/demores-item-pizza.svg',
    rosticceria: '/demo-menu/demores-item-rosticceria.svg',
  },
} as const;

function getDemoresImageKey(categoryName: unknown): keyof typeof DEMORES_MENU_IMAGES.categories | null {
  const value = typeof categoryName === 'string' ? categoryName.toLowerCase() : '';
  if (value.includes('bibite')) return 'bibite';
  if (value.includes('kebab') || value.includes('saltimbocca')) return 'kebab';
  if (value.includes('pizze') || value.includes('pizza')) return 'pizze';
  if (value.includes('rosticceria') || value.includes('contorni')) return 'rosticceria';
  return null;
}

function getDemoMenuImageUrl(slug: string | undefined, categoryName: unknown, type: 'category' | 'item') {
  if (String(slug ?? '').toLowerCase() !== 'demores') return null;
  const key = getDemoresImageKey(categoryName);
  if (!key) return null;
  return type === 'category' ? DEMORES_MENU_IMAGES.categories[key] : DEMORES_MENU_IMAGES.items[key];
}

function toPublicIncludedComponents(components: any[]) {
  return components
    .map((component: any) => {
      const name = typeof component?.name === 'string' ? component.name.trim() : '';
      if (!name) return null;
      const quantity = Math.max(1, Number(component.quantity) || 1);
      return {
        name,
        ...(quantity !== 1 ? { quantity } : {}),
        ...(typeof component.group === 'string' && component.group.trim() ? { group: component.group.trim() } : {}),
      };
    })
    .filter(Boolean);
}

function toPublicMenuItem(item: any, publicBase: string, restaurant?: any, date?: string | null, time?: string | null) {
  const activePromotion = activePromotionForMenuItem(item, restaurant, date, time);
  const regularBasePrice = toMoneyNumber(item?.basePrice);
  const includedComponents = effectiveIncludedComponentsForMenuItem(item, restaurant);
  const categoryFallback = getDemoMenuImageUrl(restaurant?.slug, item?.category?.name, 'category');
  const itemFallback = getDemoMenuImageUrl(restaurant?.slug, item?.category?.name, 'item');
  const dietaryTags = (Array.isArray(item?.dietaryTags) ? item.dietaryTags : [])
    .map((tag: any) => ({
      documentId: tag.documentId,
      name: tag.name,
      icon: tag.icon ?? 'AlertTriangle',
      color: tag.color ?? '#B7791F',
      sortOrder: Number(tag.sortOrder ?? 0),
    }))
    .filter((tag: any) => tag.documentId && tag.name)
    .sort((a: any, b: any) => a.sortOrder - b.sortOrder || String(a.name).localeCompare(String(b.name)));

  return {
    ...item,
    regularBasePrice,
    basePrice: activePromotion?.price ?? regularBasePrice,
    activePromotion,
    includedComponents: toPublicIncludedComponents(includedComponents),
    imageUrl: toPublicImageUrl(item?.imageUrl, publicBase) ?? toPublicImageUrl(itemFallback, publicBase),
    dietaryTags,
    category: item?.category
      ? {
          ...item.category,
          imageUrl: toPublicImageUrl(item.category.imageUrl, publicBase) ?? toPublicImageUrl(categoryFallback, publicBase),
        }
      : null,
  };
}

function toPublicMenuCategory(category: any, publicBase: string, restaurant?: any) {
  const categoryFallback = getDemoMenuImageUrl(restaurant?.slug, category?.name, 'category');
  return {
    documentId: category.documentId,
    name: category.name,
    description: category.description ?? null,
    sortOrder: Number(category.sortOrder ?? 0),
    imageUrl: toPublicImageUrl(category.imageUrl, publicBase) ?? toPublicImageUrl(categoryFallback, publicBase),
  };
}

function getPublicOrderStatusUrl(slug: string | null | undefined, documentId: string | null | undefined) {
  if (!slug || !documentId) return null;
  const marketplaceUrl = getMarketplaceUrl();
  const path = `/restaurants/${slug}/orders/${documentId}`;
  return `${marketplaceUrl}${path}`;
}

function getEstimatedReadyAt(order: any) {
  if (order.estimatedReadyMinutes != null && order.updatedAt) {
    const acceptedAt = new Date(order.updatedAt).getTime();
    const minutes = Number(order.estimatedReadyMinutes);
    if (Number.isFinite(acceptedAt) && Number.isFinite(minutes)) {
      return new Date(acceptedAt + minutes * 60_000).toISOString();
    }
  }

  if (order.status === 'approved' && order.date && order.time) {
    const readyAt = zonedDateTimeToUtc(order.date, order.time, order.restaurant?.timezoneId);
    if (readyAt) return readyAt.toISOString();
  }

  if (order.status === 'approved' && order.dateTime) {
    const readyAt = new Date(order.dateTime);
    if (Number.isFinite(readyAt.getTime())) return readyAt.toISOString();
  }

  return null;
}

function selectedOptionTotal(selectedOptions: unknown): number {
  if (!Array.isArray(selectedOptions)) return 0;
  return selectedOptions.reduce((sum, option: any) => {
    const quantity = Math.max(1, Number(option?.quantity) || 1);
    const priceDelta = Number(option?.priceDelta ?? 0);
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0);
  }, 0);
}

function selectedVariantPriceDelta(menuItem: any, variantDocumentId: unknown): number {
  const selectedId = String(variantDocumentId ?? '').trim();
  if (!selectedId) return 0;
  const variant = (Array.isArray(menuItem?.variants) ? menuItem.variants : []).find(
    (entry: any) => String(entry?.documentId ?? '').trim() === selectedId,
  );
  const priceDelta = Number(variant?.priceDelta ?? 0);
  return Number.isFinite(priceDelta) ? priceDelta : 0;
}

function summarizePreOrderItems(items: any[] | null | undefined, restaurant?: any, date?: string | null, time?: string | null) {
  return (items ?? []).map((item) => {
    const basePrice = effectiveMenuItemBasePrice(item.menuItem, restaurant, date, time);
    const weightGrams = item.menuItem?.soldByWeight === true ? Number(item.weightGrams ?? 0) : null;
    const quantity = item.menuItem?.soldByWeight === true ? 1 : Number(item.quantity ?? 1);
    const selectedOptions = normalizeSelectedOptions(item.selectedOptions);
    const variantPriceDelta = Number(item.variant?.priceDelta ?? 0) || 0;
    const optionUnitTotal = selectedOptionTotal(selectedOptions);
    const unitPrice = item.menuItem?.soldByWeight === true
      ? ((basePrice + variantPriceDelta) * (weightGrams ?? 0)) / 1000 + optionUnitTotal
      : basePrice + variantPriceDelta + optionUnitTotal;
    return {
      documentId: item.documentId,
      menuItemDocumentId: item.menuItem?.documentId ?? null,
      name: item.menuItem?.name ?? 'Item',
      variant: item.variant
        ? {
            documentId: item.variant.documentId ?? null,
            name: item.variant.name ?? null,
            priceDelta: variantPriceDelta,
          }
        : null,
      quantity,
      ...(weightGrams != null ? { weightGrams } : {}),
      ...(weightGrams != null ? { weightIsEstimate: true } : {}),
      selectedOptions,
      price: basePrice,
      basePrice,
      variantPriceDelta,
      optionTotal: optionUnitTotal,
      unitTotal: unitPrice,
      total: roundMoney(unitPrice * quantity),
    };
  });
}

function orderStatusPayload(order: any) {
  const items = summarizePreOrderItems(order.preOrderItems, order.restaurant, order.date, order.time);
  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const deliveryFee = Number(order.deliveryFee ?? 0);
  const discountAmount = Math.max(0, Number(order.discountAmount ?? order.metadata?.coupon?.discountAmount ?? 0) || 0);
  const total = roundMoney(Math.max(0, subtotal + deliveryFee - discountAmount));
  return {
    documentId: order.documentId,
    bookosId: order.bookosId ?? order.documentId,
    status: order.status,
    date: order.date,
    time: order.time,
    fulfillmentMethod: order.fulfillmentMethod ?? order.metadata?.fulfillmentMethod ?? 'pickup',
    asap: order.asap ?? order.metadata?.asap === true,
    estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
    estimatedReadyAt: getEstimatedReadyAt(order),
    restaurantName: order.restaurant?.name ?? null,
    restaurantSlug: order.restaurant?.slug ?? null,
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal,
    deliveryDistanceKm: Number(order.deliveryDistanceKm ?? 0),
    deliveryFee,
    deliveryZoneName: order.deliveryZoneName ?? order.metadata?.deliveryZone?.town ?? null,
    deliveryMinimumOrder: order.deliveryMinimumOrder ?? order.metadata?.deliveryZone?.minimumOrder ?? null,
    discountAmount,
    discountCode: order.discountCode ?? order.metadata?.coupon?.code ?? null,
    coupon: order.metadata?.coupon ?? null,
    deliveryChargePerKm: Number(order.deliveryChargePerKm ?? 0),
    deliveryFlatFee: Number(order.deliveryFlatFee ?? order.metadata?.deliveryFlatFee ?? 0),
    total,
    paymentMethod: order.paymentMethod ?? 'pay_on_arrival',
    paymentStatus: order.paymentStatus ?? 'unpaid',
    paymentProvider: order.paymentProvider ?? 'none',
    paymentCheckoutUrl: order.paymentCheckoutUrl ?? null,
    paymentCheckoutToken: order.metadata?.revolut?.token ?? null,
    paymentAmount: Number(order.paymentAmount ?? total),
    paymentCurrency: order.paymentCurrency ?? order.restaurant?.currency ?? null,
    paidAt: order.paidAt ?? null,
    statusUrl: getPublicOrderStatusUrl(order.restaurant?.slug, order.documentId),
  };
}

async function calculatePreOrderTotal(strapiInstance: any, preOrderItems: any[], deliveryFee = 0, restaurant?: any, date?: string | null, time?: string | null) {
  let subtotal = 0;
  for (const item of preOrderItems) {
    const menuItem = await strapiInstance.documents('api::menu-item.menu-item').findOne({
      documentId: item.menuItemDocumentId,
      fields: ['documentId', 'basePrice', 'promotionRules', 'soldByWeight'],
      populate: { variants: { fields: ['documentId', 'priceDelta'] } },
    });
    const quantity = menuItem?.soldByWeight === true ? 1 : Math.max(1, Number(item.quantity) || 1);
    const basePrice = effectiveMenuItemBasePrice(menuItem, restaurant, date, time);
    const variantPriceDelta = selectedVariantPriceDelta(menuItem, item.variantDocumentId);
    const optionUnitTotal = selectedOptionTotal(item.selectedOptions);
    const weightGrams = menuItem?.soldByWeight === true ? Number(item.weightGrams ?? 0) : 0;
    const itemUnitPrice = menuItem?.soldByWeight === true
      ? ((basePrice + variantPriceDelta) * weightGrams) / 1000 + optionUnitTotal
      : basePrice + variantPriceDelta + optionUnitTotal;
    subtotal += itemUnitPrice * quantity;
  }

  return {
    subtotal: roundMoney(subtotal),
    total: roundMoney(subtotal + Math.max(0, Number(deliveryFee ?? 0) || 0)),
  };
}

function normalizeCouponCode(input: unknown) {
  return String(input ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function normalizeCustomerPhone(input: unknown, restaurantSlug?: unknown) {
  const value = String(input ?? '').trim();
  if (!value) return '';
  const hasPlus = value.startsWith('+');
  const digits = value.replace(/\D+/g, '');
  const slug = String(restaurantSlug ?? '').trim().toLowerCase();
  if (!hasPlus && slug.includes('professore') || !hasPlus && slug === 'altro-che-impasto') {
    return digits.startsWith('0') ? `+39${digits.slice(1)}` : digits;
  }
  return digits ? `${hasPlus ? '+' : ''}${digits}` : '';
}

function normalizePhoneForMatch(input: unknown) {
  return normalizeCustomerPhone(input).replace(/\D+/g, '');
}

function uniqueStrings(values: unknown[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
}

function normalizeAddressKey(address: unknown, location: unknown) {
  return [address, location]
    .map((value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('|');
}

function findCustomerByPhone(customers: any[], phone: string) {
  const target = normalizePhoneForMatch(phone);
  if (!target) return null;
  return (customers ?? []).find((customer: any) => {
    const phones = Array.isArray(customer?.phones) ? customer.phones : [];
    return phones.some((entry: unknown) => {
      const candidate = normalizePhoneForMatch(entry);
      return candidate && (candidate === target || candidate.endsWith(target) || target.endsWith(candidate));
    });
  }) ?? null;
}

async function upsertCustomerProfileForOrder(
  strapiInstance: any,
  restaurantDocumentId: string,
  order: any,
  args: {
    guestName?: string | null;
    guestPhone?: string | null;
    guestEmail?: string | null;
    deliveryAddress?: string | null;
    deliveryLocation?: string | null;
    deliveryLatitude?: number | null;
    deliveryLongitude?: number | null;
  },
) {
  const phone = normalizeCustomerPhone(args.guestPhone);
  if (!phone) return;

  const customers = await strapiInstance.documents('api::customer.customer').findMany({
    filters: { restaurant: { documentId: { $eq: restaurantDocumentId } } },
    fields: ['documentId', 'name', 'emails', 'phones', 'deliveryAddresses'],
    pagination: { pageSize: 5000 },
  });
  const existing = findCustomerByPhone(customers, phone);
  const existingEmails = Array.isArray(existing?.emails) ? existing.emails : [];
  const existingPhones = Array.isArray(existing?.phones) ? existing.phones : [];
  const existingAddresses = Array.isArray(existing?.deliveryAddresses) ? existing.deliveryAddresses : [];
  const now = new Date().toISOString();
  const addressText = String(args.deliveryAddress ?? '').trim();
  const locationText = String(args.deliveryLocation ?? '').trim();
  const nextAddresses = [...existingAddresses];

  if (addressText) {
    const addressKey = normalizeAddressKey(addressText, locationText);
    const filtered = nextAddresses.filter((entry: any) => normalizeAddressKey(entry?.address, entry?.location) !== addressKey);
    filtered.unshift({
      address: addressText,
      location: locationText || null,
      latitude: args.deliveryLatitude ?? null,
      longitude: args.deliveryLongitude ?? null,
      lastUsedAt: now,
      orderDocumentId: order.documentId,
    });
    nextAddresses.splice(0, nextAddresses.length, ...filtered.slice(0, 5));
  }

  const data = {
    name: String(args.guestName ?? existing?.name ?? 'Customer').trim() || 'Customer',
    emails: uniqueStrings([...existingEmails, args.guestEmail]),
    phones: uniqueStrings([...existingPhones, phone]),
    deliveryAddresses: nextAddresses,
  };

  if (existing) {
    await strapiInstance.documents('api::customer.customer').update({
      documentId: existing.documentId,
      data,
    });
    return;
  }

  await strapiInstance.documents('api::customer.customer').create({
    data: {
      bookosId: `customer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      restaurant: restaurantDocumentId,
      ...data,
    },
  });
}

function couponLabel(coupon: any) {
  const code = normalizeCouponCode(coupon?.code);
  return String(coupon?.name ?? '').trim() || code;
}

async function countCouponUses(strapiInstance: any, restaurantDocumentId: string, code: string) {
  const orders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
    filters: { restaurant: { documentId: { $eq: restaurantDocumentId } } },
    fields: ['documentId', 'discountCode', 'metadata', 'status', 'paymentStatus'],
    pagination: { pageSize: 5000 },
  });

  return (orders ?? []).filter((order: any) => {
    if (order?.status === 'canceled' || order?.paymentStatus === 'failed') return false;
    const direct = normalizeCouponCode(order?.discountCode);
    const metadata = order?.metadata && typeof order.metadata === 'object' && !Array.isArray(order.metadata)
      ? order.metadata
      : {};
    const metaCode = normalizeCouponCode((metadata as any)?.coupon?.code);
    return direct === code || metaCode === code;
  }).length;
}

function calculateCouponDiscount(coupon: any, subtotal: number, deliveryFee: number) {
  const type = String(coupon?.discountType ?? 'percentage');
  const value = Math.max(0, Number(coupon?.discountValue ?? 0) || 0);
  const maxDiscount = coupon?.maximumDiscount == null ? null : Math.max(0, Number(coupon.maximumDiscount) || 0);
  let discount = 0;

  if (type === 'percentage') {
    discount = subtotal * Math.min(value, 100) / 100;
    if (maxDiscount != null && maxDiscount > 0) discount = Math.min(discount, maxDiscount);
  } else if (type === 'fixed_amount') {
    discount = value;
  } else if (type === 'free_delivery') {
    discount = deliveryFee;
  }

  return roundMoney(Math.min(Math.max(0, discount), subtotal + deliveryFee));
}

async function calculateCouponEligibleSubtotal(strapiInstance: any, preOrderItems: any[], coupon: any, restaurant?: any, date?: string | null, time?: string | null) {
  const scope = String(coupon?.appliesToMenu ?? 'all');
  if (scope === 'all') return null;

  const categoryIds = new Set(
    (Array.isArray(coupon?.menuCategories) ? coupon.menuCategories : [])
      .map((category: any) => String(category?.documentId ?? '').trim())
      .filter(Boolean),
  );
  const itemIds = new Set(
    (Array.isArray(coupon?.menuItems) ? coupon.menuItems : [])
      .map((item: any) => String(item?.documentId ?? '').trim())
      .filter(Boolean),
  );

  if (scope === 'categories' && categoryIds.size === 0) return 0;
  if (scope === 'items' && itemIds.size === 0) return 0;

  let eligibleSubtotal = 0;
  for (const item of preOrderItems) {
    const menuItem = await strapiInstance.documents('api::menu-item.menu-item').findOne({
      documentId: item.menuItemDocumentId,
      fields: ['documentId', 'basePrice', 'promotionRules', 'soldByWeight'],
      populate: {
        category: { fields: ['documentId'] },
        variants: { fields: ['documentId', 'priceDelta'] },
      },
    });
    if (!menuItem) continue;
    const categoryDocumentId = String(menuItem?.category?.documentId ?? '');
    const eligible =
      scope === 'items'
        ? itemIds.has(menuItem.documentId)
        : categoryIds.has(categoryDocumentId);
    if (!eligible) continue;

    const quantity = menuItem.soldByWeight === true ? 1 : Math.max(1, Number(item.quantity) || 1);
    const basePrice = effectiveMenuItemBasePrice(menuItem, restaurant, date, time);
    const variantPriceDelta = selectedVariantPriceDelta(menuItem, item.variantDocumentId);
    const optionUnitTotal = selectedOptionTotal(item.selectedOptions);
    const lineTotal = menuItem.soldByWeight === true
      ? ((basePrice + variantPriceDelta) * Number(item.weightGrams ?? 0)) / 1000 + optionUnitTotal
      : (basePrice + variantPriceDelta + optionUnitTotal) * quantity;
    eligibleSubtotal += lineTotal;
  }

  return roundMoney(eligibleSubtotal);
}

async function getCouponPreview(
  strapiInstance: any,
  restaurant: any,
  rawCode: unknown,
  totals: { subtotal: number; total: number },
  deliveryFee: number,
  fulfillmentMethod: 'pickup' | 'delivery',
  preOrderItems: any[] = [],
  orderDate?: string | null,
  orderTime?: string | null,
) {
  const code = normalizeCouponCode(rawCode);
  if (!code) return null;

  const coupons = await strapiInstance.documents('api::coupon.coupon').findMany({
    filters: {
      code: { $eq: code },
      restaurant: { documentId: { $eq: restaurant.documentId } },
    },
    populate: { menuCategories: true, menuItems: true },
    pagination: { pageSize: 1 },
  });
  const coupon = coupons?.[0];
  if (!coupon) {
    return { valid: false, message: 'Coupon code was not found.' };
  }
  if (coupon.active === false) {
    return { valid: false, message: 'This coupon is not active.' };
  }

  const now = Date.now();
  const startsAt = coupon.startsAt ? new Date(coupon.startsAt).getTime() : null;
  const endsAt = coupon.endsAt ? new Date(coupon.endsAt).getTime() : null;
  if (startsAt && Number.isFinite(startsAt) && now < startsAt) {
    return { valid: false, message: 'This coupon is not available yet.' };
  }
  if (endsAt && Number.isFinite(endsAt) && now > endsAt) {
    return { valid: false, message: 'This coupon has expired.' };
  }

  const appliesToFulfillment = String(coupon.appliesToFulfillment ?? 'all');
  if (appliesToFulfillment !== 'all' && appliesToFulfillment !== fulfillmentMethod) {
    return {
      valid: false,
      message: appliesToFulfillment === 'delivery'
        ? 'This coupon is only valid for delivery orders.'
        : 'This coupon is only valid for collection orders.',
    };
  }

  const eligibleSubtotal = await calculateCouponEligibleSubtotal(strapiInstance, preOrderItems, coupon, restaurant, orderDate, orderTime);
  const discountableSubtotal = eligibleSubtotal == null ? totals.subtotal : eligibleSubtotal;
  if (discountableSubtotal <= 0) {
    return { valid: false, message: 'This coupon does not apply to the selected items.' };
  }

  const minimumSubtotal = Math.max(0, Number(coupon.minimumSubtotal ?? 0) || 0);
  if (minimumSubtotal > 0 && totals.subtotal < minimumSubtotal) {
    return {
      valid: false,
      message: `This coupon requires a subtotal of at least ${minimumSubtotal.toFixed(2)}.`,
    };
  }

  const usageLimit = coupon.usageLimit == null ? null : Math.max(0, Number(coupon.usageLimit) || 0);
  if (usageLimit != null && usageLimit > 0) {
    const used = await countCouponUses(strapiInstance, restaurant.documentId, code);
    if (used >= usageLimit) {
      return { valid: false, message: 'This coupon has reached its usage limit.' };
    }
  }

  const discountAmount = calculateCouponDiscount(coupon, discountableSubtotal, Math.max(0, Number(deliveryFee ?? 0) || 0));
  if (discountAmount <= 0) {
    return { valid: false, message: 'This coupon does not apply to the current order.' };
  }

  return {
    valid: true,
    code,
    label: couponLabel(coupon),
    discountType: coupon.discountType,
    discountValue: Number(coupon.discountValue ?? 0) || 0,
    discountAmount,
    subtotal: totals.subtotal,
    eligibleSubtotal: discountableSubtotal,
    appliesToMenu: coupon.appliesToMenu ?? 'all',
    deliveryFee: Math.max(0, Number(deliveryFee ?? 0) || 0),
    total: roundMoney(Math.max(0, totals.total - discountAmount)),
  };
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function roundDistance(value: number) {
  return Math.round(value * 100) / 100;
}

function previousPromotionDay(day: number | null) {
  if (!day) return null;
  return day === 1 ? 7 : day - 1;
}

function parsePromotionTimeToMinutes(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value >= 0 && value <= 1440 ? Math.floor(value) : null;
  }
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes !== 0) return null;
  return hours * 60 + minutes;
}

function getPromotionDayAndMinutes(date: string | null | undefined, time: string | null | undefined, timezoneId: string | null | undefined) {
  if (date) {
    const [year, month, day] = String(date).split('-').map(Number);
    if (!year || !month || !day) return null;
    const parsed = new Date(Date.UTC(year, month - 1, day));
    const jsDay = parsed.getUTCDay();
    return {
      day: jsDay === 0 ? 7 : jsDay,
      minutes: parsePromotionTimeToMinutes(time),
    };
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezoneId || 'UTC',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  const dayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const hour = Number(part('hour'));
  const minute = Number(part('minute'));
  return {
    day: dayMap[part('weekday') ?? ''] ?? null,
    minutes: Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null,
  };
}

function promotionRuleMatchesDay(rule: any, currentDay: number | null, currentMinutes: number | null) {
  const days = Array.isArray(rule?.days) ? rule.days.map((value: unknown) => Number(value)) : [];
  if (days.length === 0) return true;
  if (currentDay != null && days.includes(currentDay)) return true;

  const carryOverUntil = parsePromotionTimeToMinutes(rule?.carryOverUntil ?? rule?.afterMidnightUntil);
  if (currentDay == null || currentMinutes == null || carryOverUntil == null) return false;
  if (currentMinutes >= carryOverUntil) return false;

  const previousDay = previousPromotionDay(currentDay);
  return previousDay != null && days.includes(previousDay);
}

function activePromotionForMenuItem(item: any, restaurant: any, date?: string | null, time?: string | null) {
  const rules = Array.isArray(item?.promotionRules) ? item.promotionRules : [];
  if (rules.length === 0) return null;

  const promotionMoment = getPromotionDayAndMinutes(date, time, restaurant?.timezoneId);
  const now = Date.now();
  for (const rule of rules) {
    if (!promotionRuleMatchesDay(rule, promotionMoment?.day ?? null, promotionMoment?.minutes ?? null)) continue;

    const startsAt = rule?.startsAt ? new Date(rule.startsAt).getTime() : null;
    const endsAt = rule?.endsAt ? new Date(rule.endsAt).getTime() : null;
    if (startsAt && Number.isFinite(startsAt) && now < startsAt) continue;
    if (endsAt && Number.isFinite(endsAt) && now > endsAt) continue;

    const price = toMoneyNumber(rule?.price);
    if (price <= 0) continue;
    return {
      price,
      regularPrice: toMoneyNumber(item?.basePrice),
      label: typeof rule?.label === 'string' ? rule.label.trim() : null,
    };
  }
  return null;
}

function effectiveMenuItemBasePrice(item: any, restaurant: any, date?: string | null, time?: string | null) {
  return activePromotionForMenuItem(item, restaurant, date, time)?.price ?? toMoneyNumber(item?.basePrice);
}

function parseCoordinate(value: unknown) {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN;
  return Number.isFinite(n) ? n : null;
}

function isValidCoordinates(coords: Coordinates | null) {
  return (
    coords != null &&
    coords.latitude >= -90 &&
    coords.latitude <= 90 &&
    coords.longitude >= -180 &&
    coords.longitude <= 180
  );
}

function coordinatesFromAddress(address: any): Coordinates | null {
  const coords = {
    latitude: parseCoordinate(address?.latitude) ?? NaN,
    longitude: parseCoordinate(address?.longitude) ?? NaN,
  };
  return isValidCoordinates(coords) ? coords : null;
}

function coordinatesFromBody(body: Record<string, unknown>): Coordinates | null {
  const explicit = {
    latitude: parseCoordinate(body.deliveryLatitude ?? body.deliveryLat) ?? NaN,
    longitude: parseCoordinate(body.deliveryLongitude ?? body.deliveryLng) ?? NaN,
  };
  if (isValidCoordinates(explicit)) return explicit;

  const text = [body.deliveryLocation, body.deliveryAddress]
    .filter((v) => typeof v === 'string')
    .join(' ');
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;

  const parsed = {
    latitude: Number(match[1]),
    longitude: Number(match[2]),
  };
  return isValidCoordinates(parsed) ? parsed : null;
}

function haversineKm(origin: Coordinates, destination: Coordinates) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(destination.latitude - origin.latitude);
  const dLng = toRad(destination.longitude - origin.longitude);
  const lat1 = toRad(origin.latitude);
  const lat2 = toRad(destination.latitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getRouteDistanceKm(origin: Coordinates, destination: Coordinates) {
  const base = (process.env.ROUTING_API_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const url =
      `${base}/route/v1/driving/` +
      `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}` +
      '?overview=false';
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`routing HTTP ${res.status}`);
    const body = await res.json() as any;
    const meters = body?.routes?.[0]?.distance;
    if (typeof meters === 'number' && Number.isFinite(meters) && meters > 0) {
      return { distanceKm: meters / 1000, method: 'route' as const };
    }
  } catch {
    // Fall back below. The order flow must not depend on a third-party router being reachable.
  } finally {
    clearTimeout(timeout);
  }

  return {
    distanceKm: haversineKm(origin, destination) * ROAD_DISTANCE_FACTOR,
    method: 'estimated' as const,
  };
}

async function calculateDeliveryCharge(
  restaurant: any,
  destination: Coordinates | null,
  deliveryAddress?: string | null,
  deliveryTown?: string | null,
  requireConfiguredZone = false,
) {
  const zones = getDeliveryZones(restaurant);
  const zone = findDeliveryZone(zones, {
    town: deliveryTown,
    address: deliveryAddress,
    coordinates: destination,
  });
  if (zones.length > 0 && (requireConfiguredZone || deliveryAddress || deliveryTown) && !zone) {
    throw new Error('Delivery address outside delivery zones');
  }

  const flatFee = Math.max(0, Number(restaurant?.deliveryFlatFee ?? 0) || 0);
  const rate = Math.max(0, Number(restaurant?.deliveryChargePerKm ?? 0) || 0);
  const minimumFee = Math.max(0, Number(restaurant?.deliveryMinimumFee ?? 0) || 0);
  const maxDistanceKm = Math.max(0, Number(restaurant?.deliveryMaxDistanceKm ?? 0) || 0);
  if (zone?.deliveryFee != null) {
    const deliveryFee = roundMoney(zone.deliveryFee);
    return {
      enabled: true,
      originConfigured: isValidCoordinates(coordinatesFromAddress(restaurant?.address)),
      destinationConfigured: isValidCoordinates(destination),
      distanceKm: 0,
      inDeliveryZone: true,
      maxDistanceKm: null,
      minimumDeliveryFee: minimumFee,
      deliveryFee,
      deliveryChargePerKm: 0,
      deliveryFlatFee: deliveryFee,
      method: 'zone' as const,
      zoneName: zone.town,
      minimumOrder: zone.minimumOrder,
    };
  }

  if (flatFee > 0) {
    return {
      enabled: true,
      originConfigured: isValidCoordinates(coordinatesFromAddress(restaurant?.address)),
      destinationConfigured: isValidCoordinates(destination),
      distanceKm: 0,
      inDeliveryZone: true,
      maxDistanceKm: null,
      minimumDeliveryFee: minimumFee,
      deliveryFee: roundMoney(flatFee),
      deliveryChargePerKm: 0,
      deliveryFlatFee: roundMoney(flatFee),
      method: 'flat' as const,
      ...(zone ? { zoneName: zone.town, minimumOrder: zone.minimumOrder } : {}),
    };
  }

  if (rate <= 0) {
    return {
      enabled: false,
      originConfigured: isValidCoordinates(coordinatesFromAddress(restaurant?.address)),
      destinationConfigured: isValidCoordinates(destination),
      distanceKm: 0,
      inDeliveryZone: true,
      maxDistanceKm: null,
      minimumDeliveryFee: minimumFee,
      deliveryFee: 0,
      deliveryChargePerKm: 0,
      deliveryFlatFee: 0,
      method: 'disabled',
      ...(zone ? { zoneName: zone.town, minimumOrder: zone.minimumOrder } : {}),
    };
  }

  const origin = coordinatesFromAddress(restaurant?.address);
  if (!origin) {
    throw new Error('Restaurant delivery GPS location is not configured.');
  }
  if (!isValidCoordinates(destination)) {
    throw new Error('Delivery GPS location is required to calculate the delivery fee.');
  }

  const route = await getRouteDistanceKm(origin, destination);
  const distanceKm = roundDistance(route.distanceKm);
  const inDeliveryZone = maxDistanceKm <= 0 || distanceKm <= maxDistanceKm;
  const distanceMinimumOrder = getDeliveryDistanceMinimumOrder(restaurant, distanceKm);
  const roundingMode: DeliveryFeeRoundingMode = restaurant?.deliveryFeeRoundingMode === 'ceil_distance'
    ? 'ceil_distance'
    : restaurant?.roundDeliveryFeeToNearestEuro === true ? 'nearest' : 'none';
  const deliveryFee = calculateDistanceDeliveryFee({
    distanceKm,
    ratePerKm: rate,
    minimumFee,
    roundingMode,
  });
  return {
    enabled: true,
    originConfigured: true,
    destinationConfigured: true,
    distanceKm,
    deliveryFee: inDeliveryZone ? deliveryFee : null,
    inDeliveryZone,
    maxDistanceKm: maxDistanceKm || null,
    minimumDeliveryFee: minimumFee,
    deliveryChargePerKm: rate,
    deliveryFlatFee: 0,
    method: route.method,
    minimumOrder: zone?.minimumOrder ?? distanceMinimumOrder,
    ...(zone ? { zoneName: zone.town } : {}),
  };
}

function normalizeOpeningHourMode(mode: string | null | undefined): OpeningHourSchedule | null {
  if (mode === 'restaurant') return 'booking';
  if (mode === 'takeaway') return 'order';
  if (mode === 'booking' || mode === 'order' || mode === 'delivery') return mode;
  return null;
}

function normalizeSelectedOptions(input: unknown): any[] {
  let options: unknown = input;
  if (typeof input === 'string' && input.trim()) {
    try {
      options = JSON.parse(input);
    } catch {
      options = input
        .split(/\r?\n|,/)
        .map((name) => name.trim())
        .filter(Boolean);
    }
  }

  if (!Array.isArray(options)) return [];

  return options
    .slice(0, 50)
    .map((option: any) => {
      if (typeof option === 'string') {
        const name = option.trim();
        return name ? { name } : null;
      }

      if (!option || typeof option !== 'object') return null;

      const name = String(option.name ?? option.label ?? option.menuItemName ?? '').trim();
      if (!name) return null;

      const quantity = Math.max(1, Number(option.quantity) || 1);
      const priceDelta = Number(option.priceDelta);
      return {
        name,
        ...(quantity !== 1 ? { quantity } : {}),
        ...(typeof option.group === 'string' && option.group.trim() ? { group: option.group.trim() } : {}),
        ...(typeof option.placement === 'string' && option.placement.trim() ? { placement: option.placement.trim() } : {}),
        ...(typeof option.menuItemDocumentId === 'string' && option.menuItemDocumentId.trim()
          ? { menuItemDocumentId: option.menuItemDocumentId.trim() }
          : {}),
        ...(Number.isFinite(priceDelta) && priceDelta !== 0 ? { priceDelta } : {}),
        ...(typeof option.notes === 'string' && option.notes.trim() ? { notes: option.notes.trim() } : {}),
      };
    })
    .filter(Boolean);
}

function normalizeIncludedComponents(input: unknown): any[] {
  return normalizeSelectedOptions(input)
    .map((component: any) => {
      const placement = String(component.placement ?? component.position ?? '').trim();
      return {
        ...component,
        ...(typeof component.group === 'string' && component.group.trim() ? { group: component.group.trim() } : {}),
        priceDelta: 0,
        ...(placement ? { placement } : {}),
      };
    });
}

function optionIdentity(option: any): string {
  return [
    normalizedKey(option?.group),
    normalizedKey(option?.name),
  ].filter(Boolean).join(':');
}

function mergeIncludedComponents(selectedOptions: any[], includedComponents: any[]) {
  if (includedComponents.length === 0) return selectedOptions;

  const existingKeys = new Set(selectedOptions.map(optionIdentity).filter(Boolean));
  const before: any[] = [];
  const after: any[] = [];

  for (const component of includedComponents) {
    const key = optionIdentity(component);
    if (!key || existingKeys.has(key)) continue;
    existingKeys.add(key);

    const { placement, position, ...printableComponent } = component;
    printableComponent.included = true;
    const target = /after/i.test(String(placement ?? position ?? '')) ? after : before;
    target.push(printableComponent);
  }

  return [...before, ...selectedOptions, ...after];
}

function defaultIncludedComponentsForMenuItem(item: any, restaurant?: any): any[] {
  const slug = String(restaurant?.slug ?? item?.restaurant?.slug ?? '').trim().toLowerCase();
  const name = normalizedKey(item?.name);
  if (slug === 'impasto48' && name === 'cookie monster pizza deal') {
    return [
      { name: 'Garlic Bread', placement: 'before_options' },
      { name: 'Cookie', placement: 'after_options' },
    ];
  }
  return [];
}

function effectiveIncludedComponentsForMenuItem(item: any, restaurant?: any): any[] {
  const configured = normalizeIncludedComponents(item?.includedComponents);
  return configured.length > 0
    ? configured
    : normalizeIncludedComponents(defaultIncludedComponentsForMenuItem(item, restaurant));
}

function splitSelectedOptionName(name: string) {
  const [maybeGroup, ...rest] = name.split(':');
  const optionName = rest.join(':').trim();
  return optionName ? { group: maybeGroup.trim(), name: optionName } : { group: null, name: name.trim() };
}

const CHILD_ONLY_CATEGORY_NAMES = new Set(['TOPPINGS']);
const CHILD_OPTION_PARENT_CATEGORY_NAMES = new Set(['PIZZA', 'PASTA']);

function normalizedCategoryName(item: any): string {
  return String(item?.category?.name ?? '').trim().toUpperCase();
}

function normalizedKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[\u2018\u2019\u02bc]|â€™/g, "'")
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\bchiken\b/g, 'chicken')
    .toLowerCase();
}

function optionLookupKeys(value: unknown): string[] {
  const key = normalizedKey(value);
  if (!key) return [];
  const keys = new Set([key]);
  if (key.startsWith('add ')) keys.add(key.slice(4).trim());
  else keys.add(`add ${key}`);
  return [...keys].filter(Boolean);
}

function optionNameMatches(allowedNames: Set<string>, selectedName: string) {
  return optionLookupKeys(selectedName).some((key) => allowedNames.has(key));
}

function jsonStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => String(entry ?? '').trim())
    .filter(Boolean);
}

function isChildOnlyMenuItem(item: any): boolean {
  return item?.orderRole === 'child_only' || CHILD_ONLY_CATEGORY_NAMES.has(normalizedCategoryName(item));
}

function isLegacyChildOnlyMenuItem(item: any): boolean {
  return item?.orderRole !== 'child_only' && CHILD_ONLY_CATEGORY_NAMES.has(normalizedCategoryName(item));
}

function acceptsChildOnlyOption(parent: any, child: any): boolean {
  if (isChildOnlyMenuItem(parent)) return false;

  const categoryTargets = jsonStringArray(child?.extraAppliesToCategories).map(normalizedKey);
  const itemTargets = jsonStringArray(child?.extraAppliesToItems).map(normalizedKey);
  if (categoryTargets.length > 0 || itemTargets.length > 0) {
    const parentCategoryKeys = [
      parent?.category?.documentId,
      parent?.category?.name,
    ].map(normalizedKey).filter(Boolean);
    const parentItemKeys = [
      parent?.documentId,
      parent?.name,
    ].map(normalizedKey).filter(Boolean);

    return (
      categoryTargets.some((target) => parentCategoryKeys.includes(target)) ||
      itemTargets.some((target) => parentItemKeys.includes(target))
    );
  }

  if (!isLegacyChildOnlyMenuItem(child)) return false;
  if (CHILD_OPTION_PARENT_CATEGORY_NAMES.has(normalizedCategoryName(parent))) return true;
  if (
    normalizedCategoryName(parent) === 'MEAL DEALS' &&
    (parent?.modifiers ?? []).some((modifier: any) => /pizza|pasta/i.test(String(modifier?.name ?? '')))
  ) {
    return true;
  }
  return /\bspaghetti\b/i.test(String(parent?.name ?? ''));
}

function toChildOnlyModifier(item: any) {
  return {
    id: item.id,
    documentId: item.documentId,
    bookosId: item.bookosId,
    name: item.name,
    priceDelta: Number(item.basePrice ?? 0) || 0,
    menuItemDocumentId: item.documentId,
  };
}

function toMoneyNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function shortAgentMenuId(prefix: 'M' | 'V' | 'G', documentId: unknown): string {
  const input = String(documentId ?? '').trim();
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const body = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);
  return `${prefix}${body}`;
}

function toAgentMenuItemId(item: any): string {
  return shortAgentMenuId('M', item?.documentId);
}

function toAgentMenuVariantId(variant: any): string {
  return shortAgentMenuId('V', variant?.documentId);
}

function toAgentMenuOptionGroupId(options: any[]): string {
  return shortAgentMenuId('G', JSON.stringify(options));
}

function toCompactMenuOption(option: any) {
  const name = typeof option?.name === 'string' ? option.name.trim() : '';
  if (!name) return null;
  return {
    name,
    price: toMoneyNumber(option.priceDelta),
  };
}

function toCompactAgentMenuItem(item: any, restaurant?: any, date?: string | null, time?: string | null) {
  const activePromotion = activePromotionForMenuItem(item, restaurant, date, time);
  const basePrice = activePromotion?.price ?? toMoneyNumber(item?.basePrice);
  const variants = (Array.isArray(item?.variants) ? item.variants : [])
    .filter((variant: any) => variant?.isAvailable !== false)
    .map((variant: any) => {
      const name = typeof variant?.name === 'string' ? variant.name.trim() : '';
      if (!name || !variant?.documentId) return null;
      const priceDelta = Number(variant.priceDelta ?? 0);
      return {
        id: toAgentMenuVariantId(variant),
        name,
        price: toMoneyNumber(basePrice + (Number.isFinite(priceDelta) ? priceDelta : 0)),
      };
    })
    .filter(Boolean);
  const options = (Array.isArray(item?.modifiers) ? item.modifiers : [])
    .map(toCompactMenuOption)
    .filter(Boolean);
  const includedComponents = toPublicIncludedComponents(effectiveIncludedComponentsForMenuItem(item, restaurant));

  return {
    id: toAgentMenuItemId(item),
    name: item.name,
    description: typeof item.description === 'string' && item.description.trim()
      ? item.description.trim()
      : null,
    price: basePrice,
    ...(item.soldByWeight === true ? {
      soldByWeight: true,
      priceUnit: 'kg',
      ...(Number(item.minimumWeightGrams) > 0
        ? { minimumWeightGrams: Number(item.minimumWeightGrams) }
        : {}),
      ...(Number(item.estimatedWeightGramsPerPiece) > 0
        ? { estimatedWeightGramsPerPiece: Number(item.estimatedWeightGramsPerPiece) }
        : {}),
    } : {}),
    ...(activePromotion ? { regularPrice: activePromotion.regularPrice, promotion: activePromotion } : {}),
    ...(includedComponents.length > 0 ? { includes: includedComponents } : {}),
    ...(variants.length > 0 ? { variants } : {}),
    ...(options.length > 0 ? { options } : {}),
  };
}

function toCompactAgentMenuPayload(
  items: any[],
  restaurant?: any,
  date?: string | null,
  time?: string | null,
  meta?: Record<string, unknown>,
) {
  const optionGroups = new Map<string, { id: string; options: any[] }>();
  const data = items.map((item: any) => {
    const compact = toCompactAgentMenuItem(item, restaurant, date, time);
    const options = Array.isArray(compact.options) ? compact.options : [];
    if (options.length === 0) return compact;

    const optionGroupId = toAgentMenuOptionGroupId(options);
    if (!optionGroups.has(optionGroupId)) {
      optionGroups.set(optionGroupId, { id: optionGroupId, options });
    }

    const { options: _options, ...withoutOptions } = compact;
    return {
      ...withoutOptions,
      optionGroupId,
    };
  });

  return {
    data,
    ...(meta ? { meta } : {}),
    ...(optionGroups.size > 0 ? { optionGroups: Array.from(optionGroups.values()) } : {}),
  };
}

function clampAgentMenuPageSize(value: unknown): number {
  const parsed = Number(value ?? 200);
  if (!Number.isFinite(parsed)) return 200;
  return Math.max(1, Math.min(250, Math.floor(parsed)));
}

function agentMenuTextMatches(value: unknown, query: string): boolean {
  return normalizedKey(value).includes(query);
}

function agentMenuItemMatchesQuery(item: any, query: string): boolean {
  if (!query) return true;
  if (agentMenuTextMatches(item?.name, query)) return true;
  if (agentMenuTextMatches(item?.description, query)) return true;
  if (agentMenuTextMatches(item?.category?.name, query)) return true;
  if ((item?.variants ?? []).some((variant: any) => agentMenuTextMatches(variant?.name, query))) return true;
  if ((item?.modifiers ?? []).some((modifier: any) => agentMenuTextMatches(modifier?.name, query))) return true;
  if (effectiveIncludedComponentsForMenuItem(item).some((component) => agentMenuTextMatches(component?.name, query))) {
    return true;
  }
  return false;
}

function agentMenuItemMatchesCategory(item: any, categoryQuery: string, categoryId?: string): boolean {
  if (categoryId && item?.category?.documentId === categoryId) return true;
  if (!categoryQuery) return !categoryId;
  return agentMenuTextMatches(item?.category?.name, categoryQuery);
}

function attachChildOnlyOptions(items: any[]): any[] {
  const childOnlyItems = items.filter(isChildOnlyMenuItem);

  if (childOnlyItems.length === 0) {
    return items;
  }

  return items
    .filter((item) => !isChildOnlyMenuItem(item))
    .map((item) => {
      const childOnlyModifiers = childOnlyItems
        .filter((child) => acceptsChildOnlyOption(item, child))
        .map(toChildOnlyModifier);
      if (childOnlyModifiers.length === 0) return item;
      const seen = new Set<string>();
      const modifiers = [
        ...(Array.isArray(item.modifiers) ? item.modifiers : []),
        ...childOnlyModifiers,
      ].filter((modifier) => {
        const key = normalizedKey(modifier?.name);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      return {
        ...item,
        modifiers,
      };
    });
}

async function findAllDocuments(documentService: any, params: any, pageSize = 1000) {
  const all: any[] = [];
  let page = 1;

  while (true) {
    const rows = await documentService.findMany({
      ...params,
      pagination: {
        ...(params?.pagination ?? {}),
        page,
        pageSize,
      },
    });

    const pageRows = Array.isArray(rows) ? rows : [];
    all.push(...pageRows);
    if (pageRows.length < pageSize) break;
    page++;
  }

  return all;
}

async function loadApplicableChildOnlyOptions(strapiInstance: any, parentItem: any) {
  const restaurantDocumentId = parentItem?.restaurant?.documentId;
  if (!restaurantDocumentId) return [];

  const allItems = await findAllDocuments(strapiInstance.documents('api::menu-item.menu-item'), {
    filters: {
      restaurant: { documentId: { $eq: restaurantDocumentId } },
      isAvailable: { $eq: true },
      deleted: { $ne: true },
    },
    fields: ['documentId', 'bookosId', 'name', 'basePrice', 'orderRole', 'extraAppliesToCategories', 'extraAppliesToItems'],
    populate: { category: { fields: ['documentId', 'name'] } },
  });

  return (allItems ?? [])
    .filter(isChildOnlyMenuItem)
    .filter((child: any) => acceptsChildOnlyOption(parentItem, child))
    .map(toChildOnlyModifier);
}

async function validateAndNormalizePreOrderOptions(strapiInstance: any, preOrderItems: any[]) {
  for (const item of preOrderItems) {
    const menuItem = await strapiInstance.documents('api::menu-item.menu-item').findOne({
      documentId: item.menuItemDocumentId,
      fields: ['documentId', 'name', 'orderRole', 'includedComponents', 'soldByWeight', 'minimumWeightGrams', 'estimatedWeightGramsPerPiece'],
      populate: {
        category: { fields: ['documentId', 'name'] },
        restaurant: { fields: ['documentId', 'slug'] },
        // Keep the linked extra id when validating POS selections. Names can be
        // edited/translated (and EXTRA 4 carries a required-note suffix), while
        // the id remains the stable identity sent by the admin app.
        // menuItemDocumentId is a derived public-menu value, not a field on
        // menu-modifier. The linked modifier documentId is the stable id.
        modifiers: { fields: ['documentId', 'name', 'priceDelta'] },
        variants: { fields: ['documentId', 'name', 'priceDelta', 'isAvailable'] },
      },
    });

    if (!menuItem) {
      return `Menu item ${item.menuItemDocumentId} was not found.`;
    }

    if (menuItem.soldByWeight === true) {
      const weightGrams = Number(item.weightGrams);
      const minimumWeightGrams = Math.max(1, Number(menuItem.minimumWeightGrams) || 1);
      if (!Number.isInteger(weightGrams) || weightGrams < minimumWeightGrams || weightGrams > 10000000) {
        return `Enter a valid weight of at least ${minimumWeightGrams} grams for ${menuItem.name}.`;
      }
      item.weightGrams = weightGrams;
      item.quantity = 1;
      item.weightIsEstimate = true;
    } else if (item.weightGrams != null) {
      return `${menuItem.name} is sold by item, so weight must not be provided.`;
    }

    const selectedVariantDocumentId = String(item.variantDocumentId ?? '').trim();
    if (selectedVariantDocumentId) {
      const selectedVariant = (menuItem.variants ?? []).find(
        (variant: any) => String(variant?.documentId ?? '').trim() === selectedVariantDocumentId,
      );
      if (!selectedVariant || selectedVariant.isAvailable === false) {
        return 'Selected variant ' + selectedVariantDocumentId + ' is not available for ' + menuItem.name + '.';
      }
      item.variantDocumentId = selectedVariant.documentId;
    }

    if (isChildOnlyMenuItem(menuItem)) {
      return `${menuItem?.name ?? 'This item'} must be added as an option under a pizza or spaghetti item, not ordered alone.`;
    }

    const applicableChildOnlyOptions = await loadApplicableChildOnlyOptions(strapiInstance, menuItem);
    const allowedOptions = new Map<string, { name: string; group?: string; priceDelta: number; menuItemDocumentId?: string }>();
    for (const modifier of [
      ...(menuItem?.modifiers ?? []),
      ...applicableChildOnlyOptions,
    ]) {
      const parsed = splitSelectedOptionName(String(modifier.name ?? ''));
      const allowedOption = {
        name: parsed.name,
        ...(parsed.group ? { group: parsed.group } : {}),
        priceDelta: Number(modifier.priceDelta ?? 0) || 0,
        ...(typeof (modifier.menuItemDocumentId ?? modifier.documentId) === 'string'
          ? { menuItemDocumentId: modifier.menuItemDocumentId ?? modifier.documentId }
          : {}),
      };
      for (const key of optionLookupKeys(parsed.name)) {
        allowedOptions.set(key, allowedOption);
      }
    }

    const groups = new Map<string, Set<string>>();
    for (const modifier of menuItem?.modifiers ?? []) {
      const parsed = splitSelectedOptionName(String(modifier.name ?? ''));
      if (!parsed.group || !parsed.name) continue;
      const existing = groups.get(parsed.group) ?? new Set<string>();
      for (const key of optionLookupKeys(parsed.name)) existing.add(key);
      groups.set(parsed.group, existing);
    }

    const explicitSelections = new Map<string, string[]>();
    const ungroupedSelections: string[] = [];
    for (const option of item.selectedOptions ?? []) {
      const parsed = splitSelectedOptionName(String(option.name ?? ''));
      const group = typeof option.group === 'string' && option.group.trim() ? option.group.trim() : parsed.group;
      const name = parsed.name;
      if (!name) continue;
      if (group) {
        explicitSelections.set(group, [...(explicitSelections.get(group) ?? []), name]);
      } else {
        ungroupedSelections.push(name);
      }
    }

    if ((item.selectedOptions ?? []).length > 0 && allowedOptions.size === 0) {
      return `${menuItem.name} does not accept selectable extras. Use item notes for removals or special instructions.`;
    }

    const normalizedSelectedOptions = [];
    for (const option of item.selectedOptions ?? []) {
      const parsed = splitSelectedOptionName(String(option.name ?? ''));
      const group = typeof option.group === 'string' && option.group.trim() ? option.group.trim() : parsed.group;
      const name = parsed.name;
      if (!name) continue;
      const requestedOptionId = typeof option.menuItemDocumentId === 'string' ? option.menuItemDocumentId.trim() : '';
      const allowed = requestedOptionId
        ? [...allowedOptions.values()].find((candidate) => candidate.menuItemDocumentId === requestedOptionId)
        : allowedOptions.get(normalizedKey(name));
      if (!allowed) {
        return `${name} is not a valid option for ${menuItem.name}.`;
      }
      normalizedSelectedOptions.push({
        name: allowed.name,
        ...(group || allowed.group ? { group: group || allowed.group } : {}),
        priceDelta: allowed.priceDelta,
        ...(allowed.menuItemDocumentId ? { menuItemDocumentId: allowed.menuItemDocumentId } : {}),
        ...(typeof option.notes === 'string' && option.notes.trim() ? { notes: option.notes.trim() } : {}),
      });
    }

    for (const [group, allowedNames] of groups.entries()) {
      const explicit = explicitSelections.get(group) ?? [];
      const matchedUngroupedIndex = explicit.length === 0
        ? ungroupedSelections.findIndex((name) => optionNameMatches(allowedNames, name))
        : -1;
      const selected = explicit.length > 0
        ? explicit
        : matchedUngroupedIndex >= 0
          ? [ungroupedSelections.splice(matchedUngroupedIndex, 1)[0]]
          : [];

      if (selected.length !== 1) {
        return `${menuItem?.name ?? 'Menu item'} requires exactly one selection for ${group}.`;
      }
      if (!optionNameMatches(allowedNames, selected[0])) {
        return `${selected[0]} is not a valid selection for ${group}.`;
      }
    }

    item.selectedOptions = mergeIncludedComponents(
      normalizedSelectedOptions,
      effectiveIncludedComponentsForMenuItem(menuItem),
    );
  }

  return null;
}

function parsePreOrderItems(input: unknown): any[] {
  let items: unknown = input;
  if (typeof input === 'string' && input.trim()) {
    try {
      items = JSON.parse(input);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(items)) return [];
  return items
    .filter((item: any) => typeof item?.menuItemDocumentId === 'string' && item.menuItemDocumentId.trim())
    .map((item: any) => ({
      ...item,
      quantity: Math.max(1, Number(item.quantity) || 1),
      selectedOptions: normalizeSelectedOptions(item.selectedOptions ?? item.options),
    }));
}

async function normalizeAgentMenuReferences(strapiInstance: any, restaurantDocumentId: string, preOrderItems: any[]) {
  const isShortAgentId = (value: unknown) => /^[MV][0-9A-Z]{6}$/i.test(String(value ?? '').trim());
  const needsResolution = preOrderItems.some((item) =>
    isShortAgentId(item?.menuItemDocumentId) ||
    isShortAgentId(item?.variantDocumentId) ||
    (item?.selectedOptions ?? []).some((option: any) => isShortAgentId(option?.menuItemDocumentId)),
  );
  if (!needsResolution) return;

  const items = await findAllDocuments(strapiInstance.documents('api::menu-item.menu-item'), {
    filters: {
      restaurant: { documentId: { $eq: restaurantDocumentId } },
      isAvailable: { $eq: true },
      deleted: { $ne: true },
    },
    fields: ['documentId'],
    populate: {
      variants: { fields: ['documentId'] },
    },
  });

  const itemIds = new Map<string, string>();
  const variantIds = new Map<string, string>();
  for (const item of items ?? []) {
    const documentId = String(item?.documentId ?? '').trim();
    if (!documentId) continue;
    itemIds.set(toAgentMenuItemId(item).toUpperCase(), documentId);
    itemIds.set(documentId, documentId);

    for (const variant of item?.variants ?? []) {
      const variantDocumentId = String(variant?.documentId ?? '').trim();
      if (!variantDocumentId) continue;
      variantIds.set(toAgentMenuVariantId(variant).toUpperCase(), variantDocumentId);
      variantIds.set(variantDocumentId, variantDocumentId);
    }
  }

  const resolve = (value: unknown, map: Map<string, string>) => {
    const id = String(value ?? '').trim();
    if (!id) return id;
    return map.get(id) ?? map.get(id.toUpperCase()) ?? id;
  };

  for (const item of preOrderItems) {
    item.menuItemDocumentId = resolve(item.menuItemDocumentId, itemIds);
    if (typeof item.variantDocumentId === 'string' && item.variantDocumentId.trim()) {
      item.variantDocumentId = resolve(item.variantDocumentId, variantIds);
    }
    for (const option of item.selectedOptions ?? []) {
      if (typeof option?.menuItemDocumentId === 'string' && option.menuItemDocumentId.trim()) {
        option.menuItemDocumentId = resolve(option.menuItemDocumentId, itemIds);
      }
    }
  }
}

function normalizePublicDateInput(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const match = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (!match) return null;
  const [, year, month, day] = match;
  const yr = Number(year);
  const mo = Number(month);
  const dy = Number(day);
  const parsed = new Date(Date.UTC(yr, mo - 1, dy));
  if (
    parsed.getUTCFullYear() !== yr ||
    parsed.getUTCMonth() !== mo - 1 ||
    parsed.getUTCDate() !== dy
  ) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

function normalizePublicTimeInput(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const exact = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  const isoLike = trimmed.match(/T(\d{1,2}):(\d{2})(?::\d{2})?/);
  const match = exact ?? isoLike;
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getLocalDateTimeParts(timezoneId: string | null | undefined) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezoneId || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = part('hour') === '24' ? '00' : part('hour').padStart(2, '0');
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${hour}:${part('minute').padStart(2, '0')}`,
  };
}

function zonedDateTimeToUtc(date: string, time: string, timezoneId: string | null | undefined) {
  const timeZone = timezoneId || 'UTC';
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null;

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let utc = new Date(targetAsUtc);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  for (let i = 0; i < 3; i += 1) {
    const parts = formatter.formatToParts(utc);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const zonedAsUtc = Date.UTC(
      Number(part('year')),
      Number(part('month')) - 1,
      Number(part('day')),
      Number(part('hour') === '24' ? '00' : part('hour')),
      Number(part('minute')),
      Number(part('second')),
    );
    const diff = targetAsUtc - zonedAsUtc;
    if (diff === 0) break;
    utc = new Date(utc.getTime() + diff);
  }

  return Number.isFinite(utc.getTime()) ? utc : null;
}

function getScheduleForRequest(
  bookingKind: 'reservation' | 'order',
  fulfillmentMethod?: 'pickup' | 'delivery',
): OpeningHourSchedule {
  if (bookingKind === 'order') {
    return fulfillmentMethod === 'delivery' ? 'delivery' : 'order';
  }
  return 'booking';
}

type OrderFulfillmentMethod = 'pickup' | 'delivery';

function getOrderSlotConfig(bookingPageConfig: any) {
  // The configured interval and capacity apply independently to each
  // fulfillment method. Availability and order creation filter by method, so
  // a capacity of 1 allows one delivery and one collection order per slot.
  const capacity = Number(bookingPageConfig?.deliveryOrderSlotCapacity ?? 0);
  const configuredInterval = Number(bookingPageConfig?.deliveryOrderSlotIntervalMinutes ?? 0);
  const enabled = Number.isInteger(capacity) && capacity > 0;

  return {
    enabled,
    capacity: enabled ? capacity : 0,
    intervalMinutes: Number.isInteger(configuredInterval) && configuredInterval > 0
      ? configuredInterval
      : 30,
  };
}

function formatOrderSlot(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getOrderSlotStart(time: string | null | undefined, openingHours: any[], intervalMinutes: number) {
  if (!time) return null;
  const [hour, minute] = time.split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  const timeMinutes = hour * 60 + minute;

  for (const openingHour of openingHours) {
    const openMinutes = Math.floor(openingHour.open / 100) * 60 + (openingHour.open % 100);
    const closeMinutes = Math.floor(openingHour.close / 100) * 60 + (openingHour.close % 100);
    if (timeMinutes < openMinutes || timeMinutes >= closeMinutes) continue;
    const slotStart = openMinutes + Math.floor((timeMinutes - openMinutes) / intervalMinutes) * intervalMinutes;
    return formatOrderSlot(slotStart);
  }

  return null;
}

function getOrderTimeSlots(openingHours: any[], slotConfig: ReturnType<typeof getOrderSlotConfig>) {
  const allSlots = new Set<string>();
  for (const openingHour of openingHours) {
    const interval = slotConfig.enabled
      ? slotConfig.intervalMinutes
      : (openingHour.seatingInterval > 0 ? openingHour.seatingInterval : 30);
    const duration = slotConfig.enabled
      ? interval
      : (openingHour.seatingDuration > 0 ? openingHour.seatingDuration : 30);
    const openMinutes = Math.floor(openingHour.open / 100) * 60 + (openingHour.open % 100);
    const closeMinutes = Math.floor(openingHour.close / 100) * 60 + (openingHour.close % 100);
    const latestStart = closeMinutes - duration;

    for (let minutes = openMinutes; minutes <= latestStart; minutes += interval) {
      allSlots.add(formatOrderSlot(minutes));
    }
  }

  return Array.from(allSlots).sort();
}

function countOrdersByOrderSlot(orders: any[], openingHours: any[], intervalMinutes: number) {
  const counts = new Map<string, number>();
  for (const order of orders) {
    if (order.status === 'canceled' || order.status === 'no_show') continue;
    if (order.paymentMethod === 'card' && order.paymentStatus === 'failed') continue;
    const slotStart = getOrderSlotStart(order.time, openingHours, intervalMinutes);
    if (slotStart) counts.set(slotStart, (counts.get(slotStart) ?? 0) + 1);
  }
  return counts;
}

class StripeWebhookBusyError extends Error {
  constructor() {
    super('Stripe webhook event is already being processed.');
    this.name = 'StripeWebhookBusyError';
  }
}

async function claimStripeWebhookEvent(strapiInstance: any, event: any, mode: StripeMode) {
  const eventId = String(event?.id ?? '').trim();
  const eventType = String(event?.type ?? '').trim();
  if (!eventId || !eventType) throw new Error('Stripe webhook is missing its event ID or type.');
  const uid = 'api::stripe-webhook-event.stripe-webhook-event';
  let existing = (await strapiInstance.documents(uid).findMany({
    filters: { eventId: { $eq: eventId } },
    fields: ['documentId', 'status', 'updatedAt'],
    pagination: { pageSize: 1 },
  }))?.[0] ?? null;

  if (!existing) {
    try {
      const created = await strapiInstance.documents(uid).create({
        data: { eventId, eventType, mode, status: 'processing' },
      });
      return { documentId: created.documentId, shouldProcess: true };
    } catch (error) {
      existing = (await strapiInstance.documents(uid).findMany({
        filters: { eventId: { $eq: eventId } },
        fields: ['documentId', 'status', 'updatedAt'],
        pagination: { pageSize: 1 },
      }))?.[0] ?? null;
      if (!existing) throw error;
    }
  }

  if (existing.status === 'processed') return { documentId: existing.documentId, shouldProcess: false };
  const updatedAt = new Date(existing.updatedAt ?? 0).getTime();
  if (existing.status === 'processing' && Date.now() - updatedAt < 5 * 60_000) {
    throw new StripeWebhookBusyError();
  }
  await strapiInstance.documents(uid).update({
    documentId: existing.documentId,
    data: { eventType, mode, status: 'processing', lastError: null },
  });
  return { documentId: existing.documentId, shouldProcess: true };
}

class OrderSlotCapacityConflict extends Error {
  constructor() {
    super('That order time is no longer available. Please choose another time.');
    this.name = 'OrderSlotCapacityConflict';
  }
}

class ProductionCapacityConflict extends Error {
  constructor() {
    super('The requested production capacity is no longer available. Please choose another time.');
    this.name = 'ProductionCapacityConflict';
  }
}

export default {
  async getPublicStatus(ctx: any) {
    const strapiInstance = strapi as any;
    const { documentId } = ctx.params as { documentId?: string };

    if (!documentId) {
      return ctx.badRequest('Missing booking documentId.');
    }

    const order = await strapiInstance.documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'bookosId',
        'status',
        'date',
        'time',
        'dateTime',
        'fulfillmentMethod',
        'asap',
        'estimatedReadyMinutes',
        'deliveryDistanceKm',
        'deliveryFee',
        'deliveryChargePerKm',
        'deliveryFlatFee',
        'paymentMethod',
        'paymentStatus',
        'paymentProvider',
        'paymentCheckoutUrl',
        'paymentAmount',
        'paymentCurrency',
        'paidAt',
        'updatedAt',
      ],
      populate: {
        restaurant: { fields: ['name', 'slug', 'timezoneId', 'currency'] },
        preOrderItems: {
          populate: {
            menuItem: { fields: ['documentId', 'name', 'basePrice', 'soldByWeight'] },
            variant: { fields: ['documentId', 'name', 'priceDelta'] },
          },
        },
      },
    });

    if (order) {
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    // Backward compatibility for collection orders created before customer-orders existed.
    const legacyBooking = await strapiInstance.documents('api::booking.booking').findOne({
      documentId,
      fields: [
        'documentId',
        'bookosId',
        'status',
        'source',
        'date',
        'time',
        'dateTime',
        'estimatedReadyMinutes',
        'updatedAt',
        'metadata',
      ],
      populate: {
        restaurant: { fields: ['name', 'slug', 'timezoneId', 'currency'] },
        preOrderItems: {
          populate: {
            menuItem: { fields: ['documentId', 'name', 'basePrice', 'soldByWeight'] },
            variant: { fields: ['documentId', 'name', 'priceDelta'] },
          },
        },
      },
    });

    const metadata = legacyBooking?.metadata ?? {};
    const isLegacyOrder =
      metadata?.bookingKind === 'order' ||
      legacyBooking?.source === 'collection';

    if (!legacyBooking || !isLegacyOrder) {
      return ctx.notFound('Order not found.');
    }

    ctx.body = { data: orderStatusPayload(legacyBooking) };
  },

  async refreshOrderPaymentStatus(ctx: any) {
    const strapiInstance = strapi as any;
    const { documentId } = ctx.params as { documentId?: string };
    if (!documentId) return ctx.badRequest('Missing order documentId.');

    const order = await strapiInstance.documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'bookosId',
        'status',
        'date',
        'time',
        'dateTime',
        'fulfillmentMethod',
        'asap',
        'estimatedReadyMinutes',
        'deliveryDistanceKm',
        'deliveryFee',
        'deliveryChargePerKm',
        'deliveryFlatFee',
        'paymentMethod',
        'paymentStatus',
        'paymentProvider',
        'paymentProviderOrderId',
        'paymentProviderAccountId',
        'paymentProviderIntentId',
        'paymentCheckoutUrl',
        'paymentAmount',
        'paymentRefundedAmount',
        'paymentCurrency',
        'paymentEnvironment',
        'paidAt',
        'metadata',
        'updatedAt',
      ],
      populate: {
        restaurant: true,
        preOrderItems: {
          populate: {
            menuItem: { fields: ['documentId', 'name', 'basePrice', 'soldByWeight'] },
            variant: { fields: ['documentId', 'name', 'priceDelta'] },
          },
        },
      },
    });

    if (!order) return ctx.notFound('Order not found.');
    if (order.paymentMethod !== 'card') {
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    if (order.paymentProvider === 'stripe' && order.paymentProviderOrderId) {
      const mode: StripeMode = order.paymentEnvironment === 'production' ? 'live' : 'test';
      const orderStripeConfig = getRestaurantStripeConfig(order.restaurant, mode);
      if (orderStripeConfig.apiConfigured && order.paymentStatus === 'pending') {
        try {
          const session = await retrieveStripeCheckoutSession({
            restaurant: order.restaurant,
            sessionId: order.paymentProviderOrderId,
            accountId: order.paymentProviderAccountId || undefined,
            mode,
          });
          const paymentIntentId = String(session?.payment_intent?.id ?? session?.payment_intent ?? '').trim();
          const metadata = {
            ...(order.metadata ?? {}),
            stripe: {
              ...(order.metadata?.stripe ?? {}),
              paymentIntentId: paymentIntentId || order.metadata?.stripe?.paymentIntentId || null,
              checkoutSessionId: session?.id ?? order.paymentProviderOrderId,
            },
          };
          if (session?.payment_status === 'paid') {
            const refreshed = await strapiInstance.documents('api::customer-order.customer-order').update({
              documentId,
              data: {
                paymentStatus: 'paid',
                paidAt: order.paidAt ?? new Date().toISOString(),
                ...(paymentIntentId ? { paymentProviderIntentId: paymentIntentId } : {}),
                metadata,
              },
            });
            ctx.body = { data: orderStatusPayload(refreshed) };
            return;
          }
          if (session?.status === 'expired') {
            const refreshed = await strapiInstance.documents('api::customer-order.customer-order').update({
              documentId,
              data: { paymentStatus: 'failed', metadata },
            });
            ctx.body = { data: orderStatusPayload(refreshed) };
            return;
          }
        } catch (error: any) {
          strapiInstance.log.warn(`[stripe-payment-status] ${documentId} refresh failed: ${error?.message ?? error}`);
        }
      }
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    if (order.paymentProvider !== 'revolut' || !order.paymentProviderOrderId) {
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    const revolutConfig = getRestaurantRevolutConfig(order.restaurant);
    if (!revolutConfig.apiConfigured) {
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    const refreshed = await refreshRevolutOrderPaymentStatus(strapiInstance, order, {
      source: 'public-payment-status',
    });
    ctx.body = { data: orderStatusPayload(refreshed.order ?? order) };
  },

  async handleRevolutWebhook(ctx: any) {
    const strapiInstance = strapi as any;
    const body = ctx.request.body ?? {};
    const event = String(body.event ?? body.type ?? '').trim().toUpperCase();
    const orderId = String(body.order_id ?? body.orderId ?? body.order?.id ?? '').trim();
    const merchantOrderExtRef = String(body.merchant_order_ext_ref ?? body.merchantOrderExtRef ?? '').trim();

    if (![
      'ORDER_COMPLETED',
      'ORDER_AUTHORISED',
      'ORDER_AUTHORIZED',
      'ORDER_PAYMENT_DECLINED',
      'ORDER_PAYMENT_FAILED',
      'ORDER_CANCELLED',
      'ORDER_CANCELED',
      'ORDER_FAILED',
    ].includes(event)) {
      ctx.status = 204;
      return;
    }

    if (!orderId && !merchantOrderExtRef) {
      strapiInstance.log.warn(`[revolut-webhook] ${event || 'unknown'} event without order id.`);
      ctx.status = 204;
      return;
    }

    const orderFields = [
      'documentId',
      'bookosId',
      'paymentMethod',
      'paymentStatus',
      'paymentProvider',
      'paymentProviderOrderId',
      'status',
      'paidAt',
      'metadata',
    ];
    const populateOrder = { restaurant: true };
    let order = null;
    if (orderId) {
      const orders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
        filters: {
          paymentMethod: { $eq: 'card' },
          paymentProvider: { $eq: 'revolut' },
          paymentProviderOrderId: { $eq: orderId },
        },
        fields: orderFields,
        populate: populateOrder,
        pagination: { pageSize: 1 },
      });
      order = orders?.[0] ?? null;
    }
    if (!order && merchantOrderExtRef) {
      order = await strapiInstance.documents('api::customer-order.customer-order').findOne({
        documentId: merchantOrderExtRef,
        fields: orderFields,
        populate: populateOrder,
      });
    }

    if (!order) {
      strapiInstance.log.warn(`[revolut-webhook] ${event} for unknown Revolut order ${orderId || merchantOrderExtRef}.`);
      ctx.status = 204;
      return;
    }

    await refreshRevolutOrderPaymentStatus(strapiInstance, order, {
      source: `revolut-webhook:${event}`,
    });

    ctx.status = 204;
  },

  async handleStripeWebhook(ctx: any) {
    const strapiInstance = strapi as any;
    const rawBody = (ctx.request.body as any)?.[Symbol.for('unparsedBody')];
    if (!rawBody) return ctx.badRequest('Missing raw Stripe webhook body.');

    let mode: StripeMode;
    try {
      const rawText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
      const unverifiedEvent = JSON.parse(rawText);
      mode = unverifiedEvent?.livemode === true ? 'live' : 'test';
    } catch {
      return ctx.badRequest('Invalid Stripe webhook payload.');
    }

    let webhookRestaurant: any = null;
    try {
      const rawText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
      const unverifiedEvent = JSON.parse(rawText);
      const restaurantDocumentId = String(unverifiedEvent?.data?.object?.metadata?.restaurantDocumentId ?? '').trim();
      if (restaurantDocumentId) {
        webhookRestaurant = await strapiInstance.documents('api::restaurant.restaurant').findOne({
          documentId: restaurantDocumentId,
          fields: ['documentId', 'stripeCredentialMode', 'stripeEnvironment', 'stripeTestWebhookSecret', 'stripeLiveWebhookSecret'],
        });
      }
    } catch {}
    const webhookConfigured = webhookRestaurant?.stripeCredentialMode === 'direct'
      ? getRestaurantStripeConfig(webhookRestaurant, mode).webhookConfigured
      : getStripePlatformStatus(mode).webhookConfigured;
    if (!webhookConfigured) {
      ctx.status = 503;
      ctx.body = { error: `Stripe ${mode} webhook secret is not configured.` };
      return;
    }

    let event: any;
    try {
      event = verifyStripeWebhookSignature(rawBody, ctx.get('Stripe-Signature'), mode, Date.now(), webhookRestaurant);
    } catch (error: any) {
      strapiInstance.log.warn(`[stripe-webhook] rejected request: ${error?.message ?? error}`);
      return ctx.badRequest('Invalid Stripe webhook signature.');
    }

    let eventLogDocumentId: string | null = null;
    try {
      const claim = await claimStripeWebhookEvent(strapiInstance, event, mode);
      eventLogDocumentId = claim.documentId;
      if (!claim.shouldProcess) {
        ctx.status = 204;
        return;
      }

      await processStripeWebhookEvent(strapiInstance, event, mode);
      await strapiInstance.documents('api::stripe-webhook-event.stripe-webhook-event').update({
        documentId: eventLogDocumentId,
        data: { status: 'processed', processedAt: new Date().toISOString(), lastError: null },
      });
      ctx.status = 204;
    } catch (error: any) {
      if (eventLogDocumentId) {
        await strapiInstance.documents('api::stripe-webhook-event.stripe-webhook-event').update({
          documentId: eventLogDocumentId,
          data: {
            status: 'failed',
            lastError: String(error?.message ?? error).slice(0, 500),
          },
        }).catch(() => undefined);
      }
      strapiInstance.log.warn(`[stripe-webhook] ${event?.type ?? 'unknown'} (${event?.id ?? 'no-id'}) failed: ${error?.message ?? error}`);
      ctx.status = 500;
      ctx.body = { error: 'Stripe webhook processing failed.' };
    }
  },

  async checkAvailability(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, date, people, time: timeFilter } = ctx.query as {
      slug?: string;
      date?: string;
      people?: string;
      time?: string;
    };

    if (!slug || !date) {
      return ctx.badRequest('Missing required query params: slug, date.');
    }

    const peopleCount = people ? parseInt(people as string, 10) : 0;

    // Resolve restaurant by slug
    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { slug: { $eq: slug } },
        fields: ['documentId', 'name', 'slug'],
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    // Fetch opening hours for this restaurant
    const openingHours = await strapiInstance
      .documents('api::opening-hour.opening-hour')
      .findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      });

    const bookingHours = (openingHours as any[]).filter(
      (oh) => normalizeOpeningHourMode(oh.mode) === 'booking',
    );

    // Parse YYYY-MM-DD in UTC to avoid timezone-based day-of-week errors
    const [yr, mo, dy] = (date as string).split('-').map(Number);
    if (!yr || !mo || !dy) return ctx.badRequest('Invalid date format. Expected YYYY-MM-DD.');
    const utcDate = new Date(Date.UTC(yr, mo - 1, dy));
    const jsDay = utcDate.getUTCDay();
    const storedDay = jsDay === 0 ? 7 : jsDay;

    // Filter to non-special opening hours matching the day
    const dayOHs = bookingHours.filter(
      (oh) => !oh.special && oh.day === storedDay,
    );

    if (dayOHs.length === 0) {
      ctx.body = { data: { open: false, date, slots: [] } };
      return;
    }

    // Build slotToOH map — tracks which opening hour governs each slot
    // (needed to compute the correct duration per party size later)
    const slotToOH = new Map<string, any>();
    const allSlots = new Set<string>();

    for (const oh of dayOHs) {
      const interval = oh.seatingInterval > 0 ? oh.seatingInterval : 30;
      const duration = oh.seatingDuration > 0 ? oh.seatingDuration : 90;

      const openMins  = Math.floor(oh.open / 100) * 60 + (oh.open % 100);
      const closeMins = Math.floor(oh.close / 100) * 60 + (oh.close % 100);
      const latestStart = closeMins - duration;

      for (let mins = openMins; mins <= latestStart; mins += interval) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        const s = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        allSlots.add(s);
        if (!slotToOH.has(s)) slotToOH.set(s, oh); // first OH wins on overlap
      }
    }

    const slots = Array.from(allSlots).sort();

    // ── Table-aware availability (only when people count is provided) ──────────

    if (peopleCount <= 0) {
      // Backward-compatible response when people is absent
      ctx.body = { data: { open: true, date, restaurantName: restaurant.name, slots } };
      return;
    }

    // Fetch all bookable, non-deleted tables for this restaurant (with area)
    const allTables = await strapiInstance.documents('api::table.table').findMany({
      filters: {
        area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        bookable: { $eq: true },
        bookableOnline: { $eq: true },
        deleted: { $eq: false },
      },
      populate: { area: true },
    });

    // Fetch all pre-defined bookable combinations (with member tables)
    const allCombinations = await strapiInstance.documents('api::table-combination.table-combination').findMany({
      filters: {
        area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        bookable: { $eq: true },
        bookableOnline: { $eq: true },
      },
      populate: { tables: true },
    });

    // Fetch all active bookings on this date with their table assignments
    const dayBookings = await strapiInstance.documents('api::booking.booking').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        date: { $eq: date },
        status: { $notIn: ['canceled', 'no_show'] },
      },
      populate: { bookingTables: { populate: { table: { fields: ['documentId'] } } } },
      fields: ['time', 'duration'],
    });

    // ── Helper functions ───────────────────────────────────────────────────────

    const toMins = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };

    // Dynamic duration — same logic as createPublic (respects useDurationByPeople)
    function getDurationForParty(oh: any, ppl: number): number {
      if (oh.useDurationByPeople && Array.isArray(oh.durationByPeople) && oh.durationByPeople.length > 0) {
        const sorted = [...oh.durationByPeople].sort((a: any, b: any) => b.people - a.people);
        const rule = sorted.find((r: any) => ppl >= r.people);
        if (rule) return rule.duration;
      }
      return oh.seatingDuration > 0 ? oh.seatingDuration : 90;
    }

    // Set of table documentIds occupied during [slotStart, slotStart+duration)
    function getBookedDocIds(slotTime: string, duration: number): Set<string> {
      const slotStart = toMins(slotTime);
      const slotEnd   = slotStart + duration;
      const booked    = new Set<string>();
      for (const booking of dayBookings as any[]) {
        if (!booking.time) continue;
        const bStart = toMins(booking.time);
        const bEnd   = bStart + (booking.duration ?? 90);
        if (bStart < slotEnd && bEnd > slotStart) {
          for (const bt of booking.bookingTables ?? []) {
            if (bt.table?.documentId) booked.add(bt.table.documentId);
          }
        }
      }
      return booked;
    }

    // Select the best available seating for the party (3-priority algorithm)
    function selectSeating(
      ppl: number,
      booked: Set<string>,
      freeTables: any[],
      combos: any[],
    ): { tableDocumentIds: string; description: string } | null {

      // freeTableIds: tables that are non-booked + non-deleted + bookable (all guaranteed by freeTables)
      const freeTableIds = new Set(freeTables.map((t) => t.documentId));

      // Priority 1: single table that fits (smallest adequate table first)
      const singles = freeTables
        .filter((t) => (t.seatsMin ?? 0) <= ppl && (t.seatsMax ?? 0) >= ppl)
        .sort((a, b) =>
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5) ||
          (a.seatsMax ?? 0) - (b.seatsMax ?? 0),
        );

      if (singles.length > 0) {
        const best = singles[0];
        return {
          tableDocumentIds: best.documentId,
          description: `${best.name} (seats ${best.seatsMin ?? '?'}–${best.seatsMax ?? '?'})`,
        };
      }

      // Priority 2: pre-defined combo — all member tables free+non-deleted, seats fit party
      const viableCombos = combos
        .filter((c) =>
          (c.seatsMin ?? 0) <= ppl &&
          (c.seatsMax ?? 0) >= ppl &&
          (c.tables ?? []).every((t: any) => freeTableIds.has(t.documentId)),
        )
        .sort((a, b) =>
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5) ||
          (a.seatsMax ?? 0) - (b.seatsMax ?? 0),
        );

      if (viableCombos.length > 0) {
        const best  = viableCombos[0];
        const ids   = (best.tables ?? []).map((t: any) => t.documentId).join(',');
        const names = (best.tables ?? []).map((t: any) => t.name).join(' + ');
        return {
          tableDocumentIds: ids,
          description: `${names} (seats ${best.seatsMin}–${best.seatsMax})`,
        };
      }

      // Priority 3: dynamic combo
      // Step 1 — find minimum number of tables needed (greedy descending by seatsMax)
      // Step 2 — among all combos of that size, pick the one with least total seats (minimise waste)
      // e.g. for 5 people: 4+2=6 beats 4+4=8 (same 2 tables, less waste)
      const pool = freeTables
        .filter((t) => t.combinable === true)
        .sort((a, b) =>
          (b.seatsMax ?? 0) - (a.seatsMax ?? 0) ||
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5),
        );

      // Step 1: minimum k
      let minK = 0;
      let runningTotal = 0;
      for (const t of pool) {
        minK++;
        runningTotal += t.seatsMax ?? 0;
        if (runningTotal >= ppl) break;
      }
      if (runningTotal < ppl) return null; // impossible even with all tables

      // Step 2: enumerate all C(pool, minK) combos, pick best
      let bestCombo: any[] | null = null;
      let bestTotal = Infinity;

      function findBestCombo(start: number, chosen: any[], total: number) {
        if (chosen.length === minK) {
          if (total >= ppl && total < bestTotal) {
            bestCombo = [...chosen];
            bestTotal = total;
          }
          return;
        }
        const remaining = minK - chosen.length;
        for (let i = start; i <= pool.length - remaining; i++) {
          findBestCombo(i + 1, [...chosen, pool[i]], total + (pool[i].seatsMax ?? 0));
        }
      }
      findBestCombo(0, [], 0);

      if (bestCombo) {
        const selected = bestCombo as any[];
        const minSum = selected.reduce((s: number, t: any) => s + (t.seatsMin ?? 0), 0);
        return {
          tableDocumentIds: selected.map((t: any) => t.documentId).join(','),
          description: `${selected.map((t: any) => t.name).join(' + ')} (seats ${minSum}–${bestTotal})`,
        };
      }

      return null; // no seating found for this slot
    }

    // ── Build availableSlots ───────────────────────────────────────────────────

    const availableSlots: { time: string; tableDocumentIds: string; description: string }[] = [];

    for (const slotTime of slots) {
      const oh = slotToOH.get(slotTime);
      if (!oh) continue;

      const duration = getDurationForParty(oh, peopleCount);

      // Skip slot if party duration extends past closing (base duration may differ from party duration)
      const ohCloseMins = Math.floor(oh.close / 100) * 60 + (oh.close % 100);
      if (toMins(slotTime) + duration > ohCloseMins) continue;

      const booked     = getBookedDocIds(slotTime, duration);
      const freeTables = (allTables as any[]).filter((t) => !booked.has(t.documentId));
      const result     = selectSeating(peopleCount, booked, freeTables, allCombinations as any[]);

      if (result) availableSlots.push({ time: slotTime, ...result });
    }

    // When a specific time was requested, surface it as a top-level field
    // so callers don't have to search through availableSlots themselves.
    const requestedSlot = timeFilter
      ? (availableSlots.find((s) => s.time === timeFilter) ?? null)
      : undefined;

    ctx.body = {
      data: {
        open: true,
        date,
        restaurantName: restaurant.name,
        slots,            // all opening-hour slots (unchanged)
        availableSlots,   // all slots with real available seating for the party
        ...(timeFilter !== undefined && {
          requestedTime: timeFilter,
          requestedSlot,  // the exact slot object if available, null if that time is booked/closed
        }),
      },
    };
  },

  async checkOrderAvailability(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, date, fulfillmentMethod } = ctx.query as {
      slug?: string;
      date?: string;
      fulfillmentMethod?: 'pickup' | 'delivery';
    };

    if (!slug || !date) {
      return ctx.badRequest('Missing required query params: slug, date.');
    }

    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { slug: { $eq: slug } },
        fields: ['documentId', 'name', 'slug', 'acceptAsapOrders', 'asapAvailabilityMode', 'asapManualUntil', 'timezoneId', 'productionSettings', 'sheAnswersTargetPosDeviceId'],
        populate: { bookingPageConfig: true },
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const schedule = fulfillmentMethod === 'delivery' ? 'delivery' : 'order';
    const openingHours = await strapiInstance
      .documents('api::opening-hour.opening-hour')
      .findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      });
    const orderHours = (openingHours as any[]).filter(
      (oh) => normalizeOpeningHourMode(oh.mode) === schedule,
    );
    const fulfillmentMethodKey: OrderFulfillmentMethod = schedule === 'delivery' ? 'delivery' : 'pickup';
    const slotConfig = getOrderSlotConfig(restaurant.bookingPageConfig);
    const productionCapacityEnabled = restaurant.productionSettings?.enabled === true;
    const productionAvailability = productionCapacityEnabled
      ? await getProductionAvailability(strapiInstance, restaurant, { date: String(date) })
      : null;
    const effectiveAsap = getEffectiveAsapAvailability(restaurant, openingHours, undefined, schedule);

    const [yr, mo, dy] = (date as string).split('-').map(Number);
    if (!yr || !mo || !dy) return ctx.badRequest('Invalid date format. Expected YYYY-MM-DD.');
    const utcDate = new Date(Date.UTC(yr, mo - 1, dy));
    const jsDay = utcDate.getUTCDay();
    const storedDay = jsDay === 0 ? 7 : jsDay;

    const dayOHs = orderHours.filter((oh) => !oh.special && oh.day === storedDay);
    if (dayOHs.length === 0) {
      const today = getLocalDateTimeParts(restaurant.timezoneId).date;
      ctx.body = {
        data: {
          open: false,
          date,
          fulfillmentMethod: schedule === 'delivery' ? 'delivery' : 'pickup',
          slots: [],
          slotCapacityEnabled: slotConfig.enabled,
          slotIntervalMinutes: slotConfig.enabled ? slotConfig.intervalMinutes : null,
          slotCapacity: slotConfig.enabled ? slotConfig.capacity : null,
          productionCapacityEnabled,
          productionAvailability,
          asapAvailable: !slotConfig.enabled && effectiveAsap.acceptAsapOrders && date === today,
          asapSlot: !slotConfig.enabled && effectiveAsap.acceptAsapOrders && date === today ? 'ASAP' : null,
          asapAvailabilityMode: effectiveAsap.asapAvailabilityMode,
          asapManualUntil: effectiveAsap.asapManualUntil,
          asapScheduleOpen: effectiveAsap.asapScheduleOpen,
        },
      };
      return;
    }

    const generatedSlots = getOrderTimeSlots(dayOHs, slotConfig);
    let slots = generatedSlots;
    let slotCounts = new Map<string, number>();
    if (slotConfig.enabled) {
      const orders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          date: { $eq: date },
          fulfillmentMethod: { $eq: fulfillmentMethodKey },
          status: { $notIn: ['canceled', 'no_show'] },
        },
        fields: ['time', 'status', 'paymentMethod', 'paymentStatus'],
        pagination: { pageSize: 1000 },
      });
      slotCounts = countOrdersByOrderSlot(orders as any[], dayOHs, slotConfig.intervalMinutes);
      slots = generatedSlots.filter((slot) => (slotCounts.get(slot) ?? 0) < slotConfig.capacity);
    }
    const tz = restaurant.timezoneId ?? 'UTC';
    const nowParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const part = (type: string) => nowParts.find((p) => p.type === type)?.value ?? '';
    const today = `${part('year')}-${part('month')}-${part('day')}`;
    const nowHHMM = `${part('hour')}:${part('minute')}`;
    const currentOrderSlot = slotConfig.enabled
      ? getOrderSlotStart(nowHHMM, dayOHs, slotConfig.intervalMinutes)
      : null;
    const asapSlot = slotConfig.enabled
      ? (
          effectiveAsap.acceptAsapOrders && date === today && currentOrderSlot &&
          (slotCounts.get(currentOrderSlot) ?? 0) < slotConfig.capacity
            ? nowHHMM
            : null
        )
      : (
          effectiveAsap.acceptAsapOrders && date === today
            ? (slots.find((slot) => slot >= nowHHMM) ?? nowHHMM)
            : null
        );

    ctx.body = {
      data: {
        open: true,
        date,
        restaurantName: restaurant.name,
        fulfillmentMethod: schedule === 'delivery' ? 'delivery' : 'pickup',
        slots,
        slotCapacityEnabled: slotConfig.enabled,
        slotIntervalMinutes: slotConfig.enabled ? slotConfig.intervalMinutes : null,
        slotCapacity: slotConfig.enabled ? slotConfig.capacity : null,
        productionCapacityEnabled,
        productionAvailability,
        asapAvailable: !!asapSlot,
        asapSlot,
        asapAvailabilityMode: effectiveAsap.asapAvailabilityMode,
        asapManualUntil: effectiveAsap.asapManualUntil,
        asapScheduleOpen: effectiveAsap.asapScheduleOpen,
      },
    };
  },

  async getOrderSettings(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug } = ctx.query as { slug?: string };

    if (!slug) {
      return ctx.badRequest('Missing required query param: slug.');
    }

    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { slug: { $eq: slug } },
        fields: [
          'documentId',
          'name',
          'slug',
          'acceptAsapOrders',
          'asapAvailabilityMode',
          'asapManualUntil',
          'timezoneId',
          'deliveryChargePerKm',
          'deliveryFlatFee',
          'deliveryMinimumFee',
          'deliveryMaxDistanceKm',
          'deliveryDistanceMinimumOrders',
          'roundDeliveryFeeToNearestEuro',
          'deliveryFeeRoundingMode',
          'deliveryZones',
          'onlinePaymentsEnabled',
          'onlinePaymentsOptional',
          'onlinePaymentProvider',
          'stripeEnvironment',
          'stripeCredentialMode',
          'stripeTestPublishableKey', 'stripeTestSecretKey', 'stripeTestWebhookSecret',
          'stripeLivePublishableKey', 'stripeLiveSecretKey', 'stripeLiveWebhookSecret',
          'revolutEnvironment',
          'revolutProductionApiKey',
          'revolutProductionPublicKey',
          'stripeTestAccountId',
          'stripeTestAccountCountry',
          'stripeTestChargesEnabled',
          'stripeTestPayoutsEnabled',
          'stripeTestDetailsSubmitted',
          'stripeTestVerificationRequired',
          'stripeLiveAccountId',
          'stripeLiveAccountCountry',
          'stripeLiveChargesEnabled',
          'stripeLivePayoutsEnabled',
          'stripeLiveDetailsSubmitted',
          'stripeLiveVerificationRequired',
        ],
        populate: { bookingPageConfig: true, address: true },
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const openingHours = await strapiInstance
      .documents('api::opening-hour.opening-hour')
      .findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        pagination: { pageSize: 1000 },
      });
    const effectiveAsap = getEffectiveAsapAvailability(restaurant, openingHours);
    const revolutConfig = getRestaurantRevolutConfig(restaurant);
    const stripeConfig = getRestaurantStripeConfig(restaurant);
    const selectedProvider = restaurant.onlinePaymentProvider === 'stripe' ? 'stripe' : 'revolut';
    const selectedPaymentConfig = selectedProvider === 'stripe' ? stripeConfig : revolutConfig;
    const now = getLocalDateTimeParts(restaurant.timezoneId);
    ctx.body = {
      data: {
        restaurantName: restaurant.name,
        restaurantSlug: restaurant.slug,
        acceptAsapOrders: effectiveAsap.acceptAsapOrders,
        asapAvailabilityMode: effectiveAsap.asapAvailabilityMode,
        asapManualUntil: effectiveAsap.asapManualUntil,
        asapScheduleOpen: effectiveAsap.asapScheduleOpen,
        asapManualExpiredToday: effectiveAsap.asapManualExpiredToday,
        allowCollectionOrders: restaurant.bookingPageConfig?.allowCollectionOrders === true,
        allowScheduledCollectionOrders: restaurant.bookingPageConfig?.allowScheduledCollectionOrders !== false,
        asapCollectionReadyMinutes: Number(restaurant.bookingPageConfig?.asapCollectionReadyMinutes ?? 15),
        deliveryOrderSlotIntervalMinutes: Number(restaurant.bookingPageConfig?.deliveryOrderSlotIntervalMinutes ?? 0),
        deliveryOrderSlotCapacity: Number(restaurant.bookingPageConfig?.deliveryOrderSlotCapacity ?? 0),
        deliveryChargePerKm: Number(restaurant.deliveryChargePerKm ?? 0),
        deliveryFlatFee: Number(restaurant.deliveryFlatFee ?? 0),
        deliveryMinimumFee: Number(restaurant.deliveryMinimumFee ?? 0),
        deliveryMaxDistanceKm: Number(restaurant.deliveryMaxDistanceKm ?? 0),
        roundDeliveryFeeToNearestEuro: restaurant.roundDeliveryFeeToNearestEuro === true,
        deliveryFeeRoundingMode: restaurant.deliveryFeeRoundingMode ?? 'none',
        deliveryZones: getDeliveryZones(restaurant).map((zone) => ({
          ...zone,
          deliveryFee: zone.deliveryFee ?? (Number(restaurant.deliveryFlatFee ?? 0) > 0
            ? Number(restaurant.deliveryFlatFee)
            : null),
          usesRestaurantFeeFallback: zone.deliveryFee == null,
        })),
        deliveryOriginConfigured: isValidCoordinates(coordinatesFromAddress(restaurant.address)),
        onlinePaymentsEnabled: selectedPaymentConfig.enabled,
        onlinePaymentsOptional: selectedPaymentConfig.optional,
        onlinePaymentProvider: selectedProvider,
        stripeEnvironment: stripeConfig.environment,
        revolutEnvironment: selectedProvider === 'stripe' ? stripeConfig.environment : revolutConfig.environment,
        revolutPublicToken: selectedProvider === 'revolut' && revolutConfig.configured ? revolutConfig.publicKey : null,
        stripeMode: stripeConfig.mode,
        stripeAccountStatus: stripeConfig.accountStatus,
        onlinePaymentsConfigured: selectedPaymentConfig.configured,
        currentDate: now.date,
        currentTime: now.time,
      },
    };
  },

  async getDeliveryQuote(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, latitude, longitude, lat, lng, address, town } = ctx.query as {
      slug?: string;
      latitude?: string;
      longitude?: string;
      lat?: string;
      lng?: string;
      address?: string;
      town?: string;
    };

    if (!slug) return ctx.badRequest('Missing required query param: slug.');
    const destination = {
      latitude: parseCoordinate(latitude ?? lat) ?? NaN,
      longitude: parseCoordinate(longitude ?? lng) ?? NaN,
    };

    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { slug: { $eq: slug } },
        fields: ['documentId', 'name', 'slug', 'currency', 'deliveryChargePerKm', 'deliveryFlatFee', 'deliveryMinimumFee', 'deliveryMaxDistanceKm', 'deliveryDistanceMinimumOrders', 'roundDeliveryFeeToNearestEuro', 'deliveryFeeRoundingMode', 'deliveryZones'],
        populate: { address: true },
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!isValidCoordinates(destination) && !address?.trim() && !town?.trim()) {
      return ctx.badRequest('A delivery address or valid latitude and longitude are required.');
    }

    try {
      const quote = await calculateDeliveryCharge(
        restaurant,
        isValidCoordinates(destination) ? destination : null,
        address,
        town,
        getDeliveryZones(restaurant).length > 0,
      );
      ctx.body = {
        data: {
          ...quote,
          currency: restaurant.currency ?? 'EUR',
        },
      };
    } catch (err: any) {
      return ctx.badRequest(err?.message ?? 'Could not calculate delivery fee.');
    }
  },

  async validateDeliveryAddress(ctx: any) {
    const strapiInstance = strapi as any;
    const body = ctx.request.body ?? {};
    const slug = String(body.restaurantSlug ?? body.slug ?? '').trim();
    const street = String(body.street ?? '').trim();
    const number = String(body.number ?? '').trim();
    const town = String(body.town ?? '').trim();
    const isAltroRequest = normalizedKey(slug) === 'altrocheimpasto';
    if (!slug || !street || !number || (!town && !isAltroRequest)) {
      return ctx.badRequest(isAltroRequest
        ? 'restaurantSlug, street, and number are required.'
        : 'restaurantSlug, street, number, and town are required.');
    }

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: slug } },
      fields: ['documentId', 'name', 'slug', 'currency', 'deliveryChargePerKm', 'deliveryFlatFee', 'deliveryMinimumFee', 'deliveryMaxDistanceKm', 'deliveryDistanceMinimumOrders', 'roundDeliveryFeeToNearestEuro', 'deliveryFeeRoundingMode', 'deliveryZones'],
      populate: { address: true },
      pagination: { pageSize: 1 },
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    try {
      if (isLamalfitanaSlug(restaurant.slug)) {
        const formattedAddress = `${street} ${number}, ${town}`;
        const zones = getDeliveryZones(restaurant);
        const zone = findDeliveryZone(zones, { town });
        const quote = zone
          ? await calculateDeliveryCharge(restaurant, null, formattedAddress, zone.town, true)
          : null;

        ctx.body = {
          data: {
            // L'Amalfitana accepts the caller-provided street and number; only
            // the town is checked against configured delivery zones.
            found: true,
            formattedAddress,
            street,
            number,
            town: zone?.town ?? town,
            lat: null,
            lng: null,
            inDeliveryZone: zone != null,
            zoneName: quote?.zoneName ?? null,
            deliveryFee: quote?.deliveryFee ?? null,
            minimumOrder: quote?.minimumOrder ?? null,
            alternatives: [],
          },
        };
        return;
      }

      const registryMatch = await matchDeliveryStreetRegistry(strapiInstance, street, town);
      const requestedLocality = resolveDeliveryLocality(town);
      const requestedArea = requestedLocality.area;
      const listedStreet = registryMatch.status === 'unique' ? registryMatch.match : null;
      if (registryMatch.status === 'none') {
        strapiInstance.log?.warn?.(`[delivery-address] shared street registry miss for ${restaurant.slug}: ${street}, ${town}`);
      }
      if (registryMatch.status === 'ambiguous') {
        ctx.body = {
          data: {
            found: false,
            formattedAddress: null,
            street: null,
            number: null,
            town: null,
            lat: null,
            lng: null,
            inDeliveryZone: false,
            zoneName: null,
            deliveryFee: null,
            minimumOrder: null,
            precision: null,
            townMismatch: null,
            area: requestedArea,
            alternatives: registryMatch.alternatives.map(formatDeliveryStreetAlternative),
          },
        };
        return;
      }
      const lookupStreet = listedStreet?.street ?? street;
      const lookupTowns = listedStreet
        ? [listedStreet.comune]
        : requestedLocality.area && requestedLocality.communes.length > 0
          ? requestedLocality.communes
          : [town];
      let results: Awaited<ReturnType<typeof geocodeDeliveryAddress>> = [];
      try {
        for (const candidateTown of lookupTowns) {
          const candidateResults = await geocodeDeliveryAddress({
            street: lookupStreet,
            number,
            town: candidateTown,
            restaurant,
          });
          results.push(...candidateResults);
        }
      } catch (error) {
        if (!listedStreet) throw error;
        results = [];
        strapiInstance.log?.warn?.(`[delivery-address] geocoder failed; using Altro street coordinates for ${listedStreet.street}, ${listedStreet.comune}`);
      }
      if (listedStreet) {
        const hasListedStreet = results.some((result) => (
          normalizedKey(result.street) === normalizedKey(listedStreet.street)
          && normalizedKey(result.town) === normalizedKey(listedStreet.comune)
        ));
        if (!hasListedStreet) {
          results.unshift({
            formattedAddress: `${listedStreet.street}, ${listedStreet.comune}`,
            street: listedStreet.street,
            number: null,
            town: listedStreet.comune,
            postalCode: null,
            latitude: listedStreet.latitude,
            longitude: listedStreet.longitude,
            searchTown: listedStreet.comune,
          });
        }
      }
      const zones = getDeliveryZones(restaurant);
      const requestedZone = findDeliveryZone(zones, { town });
      const normalizedStreet = normalizedKey(lookupStreet);
      const normalizedNumber = normalizedKey(number);
      const matchesAllowedArea = (result: (typeof results)[number]) => {
        if (zones.length === 0) return true;
        if (requestedZone) {
          const resultZone = findDeliveryZone(zones, { town: result.town, address: result.formattedAddress });
          if (resultZone === requestedZone) return true;
          const formattedAddress = normalizeDeliveryZoneText(result.formattedAddress);
          const paddedAddress = ` ${formattedAddress} `;
          return [requestedZone.town, ...requestedZone.aliases]
            .some((label) => {
              const normalizedLabel = normalizeDeliveryZoneText(label);
              return normalizedLabel && paddedAddress.includes(` ${normalizedLabel} `);
            });
        }
        return normalizedKey(result.town) === normalizedKey(town);
      };
      const streetMatches = (result: (typeof results)[number]) => {
        const resultStreet = normalizedKey(result.street);
        return resultStreet.includes(normalizedStreet) || normalizedStreet.includes(resultStreet);
      };
      const eligible = results.filter((result) => streetMatches(result) && matchesAllowedArea(result));
      const requestedTownMatches = (result: (typeof results)[number]) => (
        normalizedKey(result.town) === normalizedKey(listedStreet?.comune ?? requestedLocality.comune)
        || (!listedStreet && requestedLocality.communes.some((comune) => normalizedKey(result.town) === normalizedKey(comune)))
      );
      const numberMatches = (result: (typeof results)[number]) => (
        result.number != null && normalizedKey(result.number) === normalizedNumber
      );
      const match = eligible.find((result) => requestedTownMatches(result) && numberMatches(result))
        ?? eligible.find(requestedTownMatches)
        ?? eligible.find(numberMatches)
        ?? eligible[0]
        ?? null;

      if (!match) {
        ctx.body = {
          data: {
            found: false,
            formattedAddress: null,
            street: null,
            number: null,
            town: null,
            lat: null,
            lng: null,
            inDeliveryZone: false,
            zoneName: null,
            deliveryFee: null,
            minimumOrder: null,
            precision: null,
            townMismatch: null,
            area: requestedArea,
            alternatives: results
              .filter(requestedTownMatches)
              .map((result) => result.formattedAddress)
              .filter((value, index, values) => values.indexOf(value) === index),
          },
        };
        return;
      }

      const zone = zones.length > 0 ? requestedZone : null;
      const quote = zone || zones.length === 0
        ? await calculateDeliveryCharge(
            restaurant,
            { latitude: match.latitude, longitude: match.longitude },
            match.formattedAddress,
            zone?.town ?? match.town,
          )
        : null;
      ctx.body = {
        data: {
          found: true,
          formattedAddress: match.number == null
            ? `${match.street} ${number}, ${match.postalCode ? `${match.postalCode} ` : ''}${match.town}`
            : match.formattedAddress,
          street: match.street,
          number: match.number ?? number,
          town: zone?.town ?? match.town,
          area: requestedArea,
          precision: match.number == null ? 'street' : 'address',
          townMismatch: listedStreet
            ? normalizedKey(match.town) !== normalizedKey(listedStreet.comune)
            : !requestedLocality.communes.some((comune) => normalizedKey(match.town) === normalizedKey(comune)),
          lat: match.latitude,
          lng: match.longitude,
          inDeliveryZone: (zones.length === 0 || zone != null) && quote?.inDeliveryZone !== false,
          zoneName: zone?.town ?? null,
          deliveryFee: quote?.deliveryFee ?? null,
          distanceKm: quote?.distanceKm ?? null,
          distanceMethod: quote?.method ?? null,
          maxDistanceKm: quote?.maxDistanceKm ?? null,
          minimumOrder: quote?.minimumOrder ?? null,
          alternatives: results
            .filter((result) => result !== match && requestedTownMatches(result))
            .map((result) => result.formattedAddress),
        },
      };
    } catch (err: any) {
      strapiInstance.log?.warn?.(`[delivery-address] validation failed for restaurant ${slug}: ${err?.message ?? 'unknown error'}`);
      return ctx.internalServerError('Address validation is temporarily unavailable.');
    }
  },

  async lookupCustomerProfile(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, phone } = ctx.query as { slug?: string; phone?: string };
    if (!slug) return ctx.badRequest('Missing required query param: slug.');
    if (!phone) return ctx.badRequest('Missing required query param: phone.');

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: slug } },
      fields: ['documentId', 'slug'],
      pagination: { pageSize: 1 },
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const customers = await strapiInstance.documents('api::customer.customer').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId', 'name', 'emails', 'phones', 'deliveryAddresses'],
      pagination: { pageSize: 5000 },
    });
    const customer = findCustomerByPhone(customers, phone);
    if (!customer) {
      return ctx.send({ data: { found: false, defaultDeliveryAddress: null, deliveryAddresses: [] } });
    }

    const deliveryAddresses = (Array.isArray(customer.deliveryAddresses) ? customer.deliveryAddresses : [])
      .filter((entry: any) => String(entry?.address ?? '').trim())
      .sort((a: any, b: any) => String(b?.lastUsedAt ?? '').localeCompare(String(a?.lastUsedAt ?? '')))
      .slice(0, 5)
      .map((entry: any) => ({
        address: String(entry.address).trim(),
        location: entry.location ?? null,
        latitude: entry.latitude ?? null,
        longitude: entry.longitude ?? null,
        lastUsedAt: entry.lastUsedAt ?? null,
      }));

    return ctx.send({
      data: {
        found: true,
        name: customer.name ?? null,
        phone: normalizeCustomerPhone(phone),
        deliveryAddresses,
        defaultDeliveryAddress: deliveryAddresses[0] ?? null,
      },
    });
  },

  async validateCoupon(ctx: any) {
    const strapiInstance = strapi as any;
    const body = ctx.request.body as Record<string, unknown>;
    const restaurantSlug = String(body.restaurantSlug ?? '').trim();
    const code = normalizeCouponCode(body.code);
    const fulfillmentMethod = body.fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup';
    const deliveryFee = fulfillmentMethod === 'delivery'
      ? Math.max(0, Number(body.deliveryFee ?? 0) || 0)
      : 0;

    if (!restaurantSlug) return ctx.badRequest('restaurantSlug is required.');
    if (!code) return ctx.badRequest('Coupon code is required.');

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: restaurantSlug } },
      fields: ['documentId', 'name', 'slug', 'currency', 'timezoneId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const preOrderItems = parsePreOrderItems(body.preOrderItems);
    if (preOrderItems.length === 0) return ctx.badRequest('At least one menu item is required.');
    await normalizeAgentMenuReferences(strapiInstance, restaurant.documentId, preOrderItems);

    const optionValidationError = await validateAndNormalizePreOrderOptions(strapiInstance, preOrderItems);
    if (optionValidationError) return ctx.badRequest(optionValidationError);

    const orderDate = typeof body.date === 'string' ? body.date : null;
    const orderTime = typeof body.time === 'string' ? body.time : null;
    const totals = await calculatePreOrderTotal(strapiInstance, preOrderItems, deliveryFee, restaurant, orderDate, orderTime);
    const preview = await getCouponPreview(strapiInstance, restaurant, code, totals, deliveryFee, fulfillmentMethod, preOrderItems, orderDate, orderTime);
    if (!preview?.valid) {
      return ctx.badRequest(preview?.message ?? 'Coupon code is not valid.');
    }

    ctx.body = {
      data: {
        ...preview,
        currency: restaurant.currency ?? 'EUR',
      },
    };
  },

  async createPublic(ctx: any) {
    const strapiInstance = strapi as any;
    const body = ctx.request.body as Record<string, unknown>;

    let {
      restaurantSlug,
      date,
      time,
      people,
      message,
      customAnswers,
    } = body as {
      restaurantSlug: string;
      date: string;
      time: string;
      people: number;
      message?: string;
      customAnswers?: Record<string, unknown>;
    };

    date = normalizePublicDateInput(date) as any;
    time = normalizePublicTimeInput(time) as any;

    // Support both nested guest object (web form) and flat fields (ElevenLabs tool call)
    const guestObj = body.guest as { name?: string; phone?: string; email?: string } | undefined;
    let guestName = guestObj?.name ?? (body.guestName as string | undefined);
    let guestPhone = guestObj?.phone ?? (body.guestPhone as string | undefined);
    const guestEmail = guestObj?.email ?? (body.guestEmail as string | undefined);

    const inputSource = (body.source as string) || 'website';
    const clientRequestId = typeof body.clientRequestId === 'string' && body.clientRequestId.trim()
      ? body.clientRequestId.trim().slice(0, 160)
      : null;
    const acceptedTerms = body.acceptedTerms as boolean | undefined;
    const tableDocumentIds = body.tableDocumentIds as string | undefined;
    const routeForcedKind =
      ctx.path.endsWith('/api/public/orders')
        ? 'order'
        : ctx.path.endsWith('/api/public/reservations')
          ? 'reservation'
          : undefined;
    const bookingKindInput = (routeForcedKind ?? body.bookingKind) as 'reservation' | 'order' | undefined;
    const fulfillmentMethodInput = body.fulfillmentMethod as 'pickup' | 'collection' | 'delivery' | undefined;
    const deliveryAddress = body.deliveryAddress as string | undefined;
    const deliveryLocation = body.deliveryLocation as string | undefined;
    const deliveryTown = typeof body.deliveryTown === 'string' ? body.deliveryTown.trim() : undefined;
    const asap = body.asap === true || body.asap === 'true';
    const isLegacyCollectionSource = inputSource === 'collection';
    const bookingKind =
      bookingKindInput === 'order' ||
      fulfillmentMethodInput != null ||
      isLegacyCollectionSource
        ? 'order'
        : 'reservation';
    const fulfillmentMethod =
      bookingKind === 'order'
        ? fulfillmentMethodInput === 'delivery'
          ? 'delivery'
          : 'pickup'
        : undefined;
    let paymentMethod: 'card' | 'pay_on_arrival' = bookingKind === 'order' && body.paymentMethod === 'card' ? 'card' : 'pay_on_arrival';
    const source = isLegacyCollectionSource ? 'website' : inputSource;
    let resolvedRestaurantForNtfy: any = null;
    let daSandoOrderNumber: number | null = null;

    const notifyOrderRequestFailed = async (error: string, details: Record<string, unknown> = {}) => {
      if (bookingKind !== 'order') return;
      await notifyOrderFailed({
        restaurant: resolvedRestaurantForNtfy ?? {
          slug: restaurantSlug,
          name: restaurantSlug || 'Unknown restaurant',
        },
        error,
        source,
        fulfillmentMethod: fulfillmentMethod ?? null,
        asap,
        guestName: guestName ?? null,
        guestPhone: guestPhone ?? null,
        date: date ?? null,
        time: time ?? null,
        details: {
          path: ctx.path,
          status: details.status ?? 400,
          ...details,
        },
      });
    };

    const badOrderRequest = async (message: string, details: Record<string, unknown> = {}) => {
      await notifyOrderRequestFailed(message, { status: 400, ...details });
      return ctx.badRequest(message, details);
    };

    const forbiddenOrderRequest = async (message: string, details: Record<string, unknown> = {}) => {
      await notifyOrderRequestFailed(message, { status: 403, ...details });
      return ctx.forbidden(message);
    };

    // Validate required fields
    if (!acceptedTerms) {
      return badOrderRequest('You must accept the terms and conditions.');
    }
    if (!restaurantSlug || !people) {
      return badOrderRequest('Missing required fields: restaurantSlug and people.');
    }
    if (!guestPhone) {
      return badOrderRequest('Phone number is required.');
    }

    // Resolve restaurant by slug
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: restaurantSlug } },
      fields: [
        'elevenlabsAgentId',
        'documentId',
        'name',
        'slug',
        'plan',
        'acceptAsapOrders',
        'asapAvailabilityMode',
        'asapManualUntil',
        'timezoneId',
        'sheAnswersAllowBookings',
        'sheAnswersAllowOrders',
        'deliveryChargePerKm',
        'deliveryFlatFee',
        'deliveryMinimumFee',
        'deliveryMaxDistanceKm',
        'deliveryDistanceMinimumOrders',
        'roundDeliveryFeeToNearestEuro',
        'deliveryFeeRoundingMode',
        'deliveryZones',
        'currency',
        'onlinePaymentsEnabled',
        'onlinePaymentsOptional',
        'onlinePaymentProvider',
        'stripeEnvironment',
        'stripeCredentialMode',
        'stripeTestPublishableKey', 'stripeTestSecretKey', 'stripeTestWebhookSecret',
        'stripeLivePublishableKey', 'stripeLiveSecretKey', 'stripeLiveWebhookSecret',
        'revolutEnvironment',
        'revolutProductionApiKey',
        'revolutProductionPublicKey',
        'stripeTestAccountId',
        'stripeTestAccountCountry',
        'stripeTestChargesEnabled',
        'stripeTestPayoutsEnabled',
        'stripeTestDetailsSubmitted',
        'stripeTestVerificationRequired',
        'stripeLiveAccountId',
        'stripeLiveAccountCountry',
        'stripeLiveChargesEnabled',
        'stripeLivePayoutsEnabled',
        'stripeLiveDetailsSubmitted',
        'stripeLiveVerificationRequired',
      ],
      populate: { bookingPageConfig: true, address: true },
    });

    const restaurant = restaurants?.[0];
    resolvedRestaurantForNtfy = restaurant ?? null;
    if (!restaurant) {
      await notifyOrderRequestFailed('Restaurant not found.', { status: 404 });
      return ctx.notFound('Restaurant not found.');
    }
    guestPhone = normalizeCustomerPhone(guestPhone, restaurant.slug);
    if (clientRequestId) {
      const existingByRequest = await strapiInstance.documents('api::customer-order.customer-order').findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } }, clientRequestId: { $eq: clientRequestId } },
        pagination: { pageSize: 1 },
      });
      if (existingByRequest?.[0]) return ctx.send({ data: existingByRequest[0], idempotentReplay: true });
    }
    const revolutConfig = getRestaurantRevolutConfig(restaurant);
    const stripeConfig = getRestaurantStripeConfig(restaurant);
    const onlinePaymentProvider = restaurant.onlinePaymentProvider === 'stripe' ? 'stripe' : 'revolut';
    const selectedPaymentConfig = onlinePaymentProvider === 'stripe' ? stripeConfig : revolutConfig;
    const orderSlotConfig = getOrderSlotConfig(
      bookingKind === 'order' ? restaurant.bookingPageConfig : null,
    );
    // Internal agent sources bypass the bookingPageConfig gate — always authorised
    const internalSources = ['phone', 'she_answers', 'admin_app'];
    if (!internalSources.includes(source) && !restaurant.bookingPageConfig?.enabled) {
      return ctx.forbidden('Online booking is not enabled for this restaurant.');
    }
    if (source === 'she_answers' && bookingKind === 'reservation' && !restaurant.sheAnswersAllowBookings) {
      return ctx.forbidden('SheAnswers phone reservations are not enabled for this restaurant.');
    }
    if (source === 'she_answers' && bookingKind === 'order' && !restaurant.sheAnswersAllowOrders) {
      return forbiddenOrderRequest('SheAnswers phone ordering is not enabled for this restaurant.');
    }
    if (bookingKind === 'order' && !internalSources.includes(source) && !restaurant.bookingPageConfig?.allowCollectionOrders) {
      return forbiddenOrderRequest('Collection orders are not enabled for this restaurant.');
    }

    const isDaSandoPhoneOrder =
      bookingKind === 'order' &&
      isDaSandoSlug(restaurant.slug) &&
      ['she_answers', 'phone'].includes(source);
    if (!isDaSandoPhoneOrder && !guestName) {
      return badOrderRequest('Missing required field: guest.name.');
    }

    const requestedSchedule = getScheduleForRequest(bookingKind, fulfillmentMethod);

    const openingHours = await strapiInstance.documents('api::opening-hour.opening-hour').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
    });
    const effectiveAsap = getEffectiveAsapAvailability(restaurant, openingHours, undefined, requestedSchedule);
    if (bookingKind === 'order' && asap && !effectiveAsap.acceptAsapOrders) {
      return badOrderRequest('ASAP orders are not available right now.', {
        asapAvailabilityMode: effectiveAsap.asapAvailabilityMode,
        asapScheduleOpen: effectiveAsap.asapScheduleOpen,
      });
    }
    if (bookingKind === 'order' && asap && effectiveAsap.acceptAsapOrders) {
      const localNow = getLocalDateTimeParts(restaurant.timezoneId);
      date = localNow.date;
      time = localNow.time;
    }
    if (!date) {
      return badOrderRequest('Invalid date format. Expected YYYY-MM-DD, matching the customer page payload.');
    }
    if (!time) {
      return badOrderRequest('Invalid time format. Expected HH:MM in 24-hour time, matching the customer page payload.');
    }
    if (bookingKind === 'order' && fulfillmentMethod === 'delivery' && !deliveryAddress?.trim()) {
      return badOrderRequest('Delivery address is required.');
    }
    const deliveryCoordinates = bookingKind === 'order' && fulfillmentMethod === 'delivery'
      ? coordinatesFromBody(body)
      : null;
    let deliveryQuote: Awaited<ReturnType<typeof calculateDeliveryCharge>> | null = null;
    if (bookingKind === 'order' && fulfillmentMethod === 'delivery') {
      try {
        deliveryQuote = await calculateDeliveryCharge(
          restaurant,
          deliveryCoordinates,
          deliveryAddress,
          deliveryTown,
          true,
        );
        if (deliveryQuote.inDeliveryZone === false) {
          return badOrderRequest('Delivery address outside maximum delivery distance.', {
            code: 'outside_delivery_zone',
            distanceKm: deliveryQuote.distanceKm,
            maxDistanceKm: deliveryQuote.maxDistanceKm,
          });
        }
      } catch (err: any) {
        const message = err?.message ?? 'Could not calculate delivery fee.';
        return badOrderRequest(message, message === 'Delivery address outside delivery zones'
          ? { code: 'outside_delivery_zone', town: deliveryTown ?? null }
          : {});
      }
    }

    // Find opening hour for the given date + time (parse in UTC to avoid TZ issues)
    const [bYr, bMo, bDy] = (date as string).split('-').map(Number);
    const utcBookDate = new Date(Date.UTC(bYr, bMo - 1, bDy));
    const jsDay = utcBookDate.getUTCDay();
    const dayOfWeek = jsDay === 0 ? 7 : jsDay;

    const relevantOpeningHours = (openingHours as any[]).filter(
      (oh) => normalizeOpeningHourMode(oh.mode) === requestedSchedule,
    );

    // Convert "HH:MM" to HHMM integer for comparison
    const [hh, mm] = (time as string).split(':').map(Number);
    const timeHHMM = hh * 100 + mm;

    const matchingOH = relevantOpeningHours.find((oh: any) => {
      return oh.day === dayOfWeek && oh.open <= timeHHMM && oh.close > timeHHMM;
    });

    let isImmediateFallback = false;
    if (bookingKind === 'order' && fulfillmentMethod !== 'delivery' && effectiveAsap.acceptAsapOrders && !asap && !matchingOH) {
      const selectedAt = new Date(`${date}T${time}:00`);
      const now = new Date();
      const diffMs = Math.abs(selectedAt.getTime() - now.getTime());
      isImmediateFallback = date === now.toISOString().slice(0, 10) && diffMs <= 90 * 60 * 1000;
    }

    const isAsapCollectionOrder =
      bookingKind === 'order' &&
      fulfillmentMethod !== 'delivery' &&
      effectiveAsap.acceptAsapOrders &&
      (asap || isImmediateFallback);

    if (!matchingOH && !isAsapCollectionOrder) {
      return badOrderRequest('Selected date/time is outside restaurant opening hours.', {
        requestedSchedule,
        dayOfWeek,
      });
    }

    // Determine booking duration
    let duration = matchingOH?.seatingDuration || (bookingKind === 'order' ? 30 : 90);
    if (matchingOH?.useDurationByPeople && Array.isArray(matchingOH.durationByPeople)) {
      const rule = matchingOH.durationByPeople
        .sort((a: any, b: any) => b.people - a.people)
        .find((r: any) => people >= r.people);
      if (rule) duration = rule.duration;
    }

    // Build dateTime strings
    const startDate = zonedDateTimeToUtc(date, time, restaurant.timezoneId);
    const startMs = startDate?.getTime() ?? NaN;
    if (!Number.isFinite(startMs)) {
      return badOrderRequest('Invalid date/time value.');
    }
    const dateTimeStr = startDate!.toISOString();
    const endMs = startMs + duration * 60 * 1000;
    const endDateTimeStr = new Date(endMs).toISOString();

    // ── Pre-flight table conflict check ──────────────────────────────────────
    // Re-validate that requested tables are still free BEFORE creating the booking.
    // This prevents the race condition where two simultaneous requests grab the same
    // tables — previously the error was swallowed after the booking was already created.
    if (tableDocumentIds && tableDocumentIds.trim().length > 0) {
      const requestedIds = tableDocumentIds.split(',').map((s: string) => s.trim()).filter(Boolean);
      const toMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      const newStart = toMins(time as string);
      const newEnd = newStart + duration;

      const conflictBookings = await strapiInstance.documents('api::booking.booking').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          date: { $eq: date },
          status: { $notIn: ['canceled', 'no_show'] },
        },
        populate: { bookingTables: { populate: { table: { fields: ['documentId'] } } } },
        fields: ['time', 'duration'],
      });

      const bookedNow = new Set<string>();
      for (const b of conflictBookings as any[]) {
        if (!b.time) continue;
        const bStart = toMins(b.time);
        const bEnd = bStart + (b.duration ?? 90);
        if (bStart < newEnd && bEnd > newStart) {
          for (const bt of b.bookingTables ?? []) {
            if (bt.table?.documentId) bookedNow.add(bt.table.documentId);
          }
        }
      }

      const conflicted = requestedIds.filter((id: string) => bookedNow.has(id));
      if (conflicted.length > 0) {
        return ctx.conflict('The selected tables are no longer available. Please refresh and choose a different time or table.');
      }
    }

    // ── Plan enforcement for customer-page bookings ───────────────────────────
    // Internal sources (phone, she_answers) bypass the customer-page limit.
    if (!internalSources.includes(source)) {
      const plan: Plan = restaurant.plan ?? 'free';
      const limits = PLAN_LIMITS[plan];
      if (limits.monthlyCustomerPageBookings !== Infinity) {
        const { customerPage } = await getMonthlyBookingCounts(strapiInstance, restaurant.documentId);
        if (customerPage >= limits.monthlyCustomerPageBookings) {
          await notifyOrderRequestFailed(
            `Monthly online booking limit reached (${limits.monthlyCustomerPageBookings}).`,
            { status: 429, plan, limit: limits.monthlyCustomerPageBookings },
          );
          return ctx.tooManyRequests(
            `Monthly online booking limit reached (${limits.monthlyCustomerPageBookings}). Please contact the restaurant directly.`,
          );
        }
      }
    }

    if (isDaSandoPhoneOrder) {
      const assigned = await nextDaSandoPhoneOrderNumber(strapiInstance, restaurant.documentId);
      guestName = assigned.label;
      daSandoOrderNumber = assigned.number;
    }

    // Build bookosId
    const bookosId = `public-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const sheAnswersCall = source === 'she_answers'
      ? await captureCallerIdentity(restaurant.elevenlabsAgentId, body.conversationId, guestPhone)
      : null;
    const metadata = {
      ...(sheAnswersCall ? { sheAnswersCall } : {}),
      ...(customAnswers ? { customAnswers } : {}),
      bookingKind,
      originChannel: source,
      ...(bookingKind === 'order'
        ? {
            fulfillmentMethod: fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
            asap: isAsapCollectionOrder,
            ...(orderSlotConfig.enabled ? { slotCapacityManaged: true } : {}),
            ...(deliveryCoordinates ? {
              deliveryLatitude: deliveryCoordinates.latitude,
              deliveryLongitude: deliveryCoordinates.longitude,
            } : {}),
            ...(deliveryQuote ? {
              deliveryDistanceKm: deliveryQuote.distanceKm,
              deliveryFee: deliveryQuote.deliveryFee,
              deliveryChargePerKm: deliveryQuote.deliveryChargePerKm,
              deliveryFlatFee: deliveryQuote.deliveryFlatFee,
              deliveryDistanceMethod: deliveryQuote.method,
            } : {}),
            ...(deliveryAddress?.trim() ? { deliveryAddress: deliveryAddress.trim() } : {}),
            ...(deliveryLocation?.trim() ? { deliveryLocation: deliveryLocation.trim() } : {}),
            paymentMethod,
            ...(daSandoOrderNumber
              ? {
                  customerNumber: daSandoOrderNumber,
                  customerNumberLabel: guestName,
                  customerNumberPolicy: 'da-sando-phone-orders-1-99',
                }
              : {}),
          }
        : {}),
    };

    if (bookingKind === 'order') {
      const preOrderItems = parsePreOrderItems(body.preOrderItems);
      if (preOrderItems.length === 0) {
        return badOrderRequest('At least one menu item is required for an order.');
      }
      await normalizeAgentMenuReferences(strapiInstance, restaurant.documentId, preOrderItems);
      const optionValidationError = await validateAndNormalizePreOrderOptions(strapiInstance, preOrderItems);
      if (optionValidationError) {
        return badOrderRequest(optionValidationError, { preOrderItems });
      }
      let productionPlan = restaurant.productionSettings?.enabled === true
        ? await planProductionAllocations(strapiInstance, restaurant, { date, time, items: preOrderItems, asap: isAsapCollectionOrder })
        : null;
      if (productionPlan && !productionPlan.feasible) {
        return ctx.conflict({
          error: 'production_capacity_unavailable',
          message: 'The requested production time is no longer available.',
          requiredCapacity: productionPlan.requiredCapacity,
        });
      }
      const hasWeightedItems = preOrderItems.some((item: any) => item.weightGrams != null);
      if (hasWeightedItems) {
        paymentMethod = 'pay_on_arrival';
        (metadata as any).paymentMethod = paymentMethod;
      } else if (selectedPaymentConfig.configured && !selectedPaymentConfig.optional && paymentMethod !== 'card') {
        return badOrderRequest('Online card payment is required for this restaurant.');
      }
      if (paymentMethod === 'card' && !selectedPaymentConfig.configured) {
        return badOrderRequest('Online card payment is not configured for this restaurant.');
      }
      const currency = String(restaurant.currency ?? 'EUR').trim().toUpperCase() || 'EUR';
      const totals = await calculatePreOrderTotal(strapiInstance, preOrderItems, deliveryQuote?.deliveryFee ?? 0, restaurant, date, time);
      const deliveryMinimum = deliveryQuote?.minimumOrder == null
        ? null
        : Math.max(0, Number(deliveryQuote.minimumOrder) || 0);
      if (fulfillmentMethod === 'delivery' && deliveryMinimum != null && totals.subtotal < deliveryMinimum) {
        const town = deliveryQuote?.zoneName ?? deliveryTown ?? 'this area';
        const missing = roundMoney(deliveryMinimum - totals.subtotal);
        const minimumLabel = new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(deliveryMinimum);
        return badOrderRequest(`Minimum order for ${town} is ${minimumLabel}`, {
          code: 'minimum_order_not_met',
          town,
          minimumOrder: deliveryMinimum,
          subtotal: totals.subtotal,
          missing,
        });
      }
      const couponPreview = await getCouponPreview(
        strapiInstance,
        restaurant,
        body.couponCode ?? body.discountCode,
        totals,
        deliveryQuote?.deliveryFee ?? 0,
        fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
        preOrderItems,
        date,
        time,
      );
      if (couponPreview && !couponPreview.valid) {
        return badOrderRequest(couponPreview.message ?? 'Coupon code is not valid.');
      }
      const discountAmount = couponPreview?.valid ? Number(couponPreview.discountAmount ?? 0) : 0;
      const orderTotal = roundMoney(Math.max(0, totals.total - discountAmount));
      const orderMetadata = {
        ...metadata,
        ...(orderSlotConfig.enabled ? { slotCapacityManaged: true } : {}),
        ...(deliveryQuote?.zoneName
          ? {
              deliveryZone: {
                town: deliveryQuote.zoneName,
                minimumOrder: deliveryQuote.minimumOrder ?? null,
                deliveryFee: deliveryQuote.deliveryFee ?? null,
              },
            }
          : {}),
        ...(couponPreview?.valid
          ? {
              coupon: {
                code: couponPreview.code,
                label: couponPreview.label,
                discountType: couponPreview.discountType,
                discountValue: couponPreview.discountValue,
                discountAmount,
              },
            }
          : {}),
      };
      const paymentProvider = paymentMethod === 'card' ? onlinePaymentProvider : 'none';
      const paymentEnvironment = paymentMethod !== 'card'
        ? null
        : paymentProvider === 'stripe'
          ? stripeConfig.environment
          : revolutConfig.environment;
      const paymentStatus = paymentMethod === 'card' ? 'pending' : 'unpaid';

      let order: any;
      let paymentCheckoutUrl: string | null = null;
      let paymentProviderOrderId: string | null = null;
      let paymentCheckoutToken: string | null = null;
      try {
        const persistOrderRecords = async () => {
          if (restaurant.productionSettings?.enabled === true) {
            productionPlan = await planProductionAllocations(strapiInstance, restaurant, { date, time, items: preOrderItems, asap: isAsapCollectionOrder });
            if (productionPlan && !productionPlan.feasible) throw new ProductionCapacityConflict();
          }
          if (orderSlotConfig.enabled) {
            const slotOpeningHours = relevantOpeningHours.filter(
              (openingHour: any) => !openingHour.special && openingHour.day === dayOfWeek,
            );
            const requestedSlot = getOrderSlotStart(time, slotOpeningHours, orderSlotConfig.intervalMinutes);
            const generatedSlots = getOrderTimeSlots(slotOpeningHours, orderSlotConfig);
            if (
              !requestedSlot ||
              !generatedSlots.includes(requestedSlot) ||
              (!isAsapCollectionOrder && requestedSlot !== time)
            ) {
              throw new OrderSlotCapacityConflict();
            }

            const existingOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
              filters: {
                restaurant: { documentId: { $eq: restaurant.documentId } },
                date: { $eq: date },
                fulfillmentMethod: { $eq: fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup' },
                status: { $notIn: ['canceled', 'no_show'] },
              },
              fields: ['time', 'status', 'paymentMethod', 'paymentStatus'],
              pagination: { pageSize: 1000 },
            });
            const slotCounts = countOrdersByOrderSlot(
              existingOrders as any[],
              slotOpeningHours,
              orderSlotConfig.intervalMinutes,
            );
            if ((slotCounts.get(requestedSlot) ?? 0) >= orderSlotConfig.capacity) {
              throw new OrderSlotCapacityConflict();
            }
          }

          order = await strapiInstance.documents('api::customer-order.customer-order').create({
            data: {
              bookosId,
              clientRequestId,
              restaurant: restaurant.documentId,
              openingHour: matchingOH?.documentId ?? null,
              date,
              time,
              dateTime: dateTimeStr,
              endDateTime: endDateTimeStr,
              people: Number(people) || 1,
              duration,
              status: 'request',
              source,
              fulfillmentMethod: fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
              asap: isAsapCollectionOrder,
              deliveryAddress: deliveryAddress?.trim() || null,
              deliveryLocation: deliveryLocation?.trim() || null,
              deliveryZoneName: deliveryQuote?.zoneName ?? null,
              deliveryMinimumOrder: deliveryQuote?.minimumOrder ?? null,
              deliveryLatitude: deliveryCoordinates?.latitude ?? null,
              deliveryLongitude: deliveryCoordinates?.longitude ?? null,
              deliveryDistanceKm: deliveryQuote?.distanceKm ?? 0,
              deliveryFee: deliveryQuote?.deliveryFee ?? 0,
              deliveryChargePerKm: deliveryQuote?.deliveryChargePerKm ?? 0,
              deliveryFlatFee: deliveryQuote?.deliveryFlatFee ?? 0,
              comment: message || '',
              guest: {
                name: guestName,
                email: guestEmail || null,
                phone: guestPhone || '',
                notificationSms: false,
                notificationEmail: false,
              },
              metadata: orderMetadata,
              subtotal: totals.subtotal,
              discountAmount,
              discountCode: couponPreview?.valid ? couponPreview.code : null,
              paymentMethod,
              paymentStatus,
              paymentProvider,
              ...(paymentProvider === 'stripe' && stripeConfig.mode === 'live'
                ? { paymentProviderAccountId: stripeConfig.accountId }
                : {}),
              paymentAmount: orderTotal,
              paymentCurrency: currency,
              paymentEnvironment,
              sendNotification: paymentMethod !== 'card',
              seenByRestaurant: false,
              activityAt: new Date().toISOString(),
            },
          });

          for (const item of preOrderItems) {
            if (!item.menuItemDocumentId) continue;
            await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').create({
              data: {
                customerOrder: order.documentId,
                menuItem: item.menuItemDocumentId,
                variant: item.variantDocumentId ?? null,
                quantity: item.quantity ?? 1,
                ...(item.weightGrams != null ? { weightGrams: item.weightGrams } : {}),
                ...(item.weightGrams != null ? { weightIsEstimate: true } : {}),
                course: item.course ?? 'main',
                notes: item.notes ?? '',
                selectedOptions: item.selectedOptions ?? [],
              },
            });
          }

          if (productionPlan?.feasible) {
            await persistProductionAllocations(strapiInstance, restaurant, order, productionPlan);
          }

          try {
            await upsertCustomerProfileForOrder(strapiInstance, restaurant.documentId, order, {
              guestName,
              guestPhone,
              guestEmail,
              deliveryAddress: deliveryAddress?.trim() || null,
              deliveryLocation: deliveryLocation?.trim() || null,
              deliveryLatitude: deliveryCoordinates?.latitude ?? null,
              deliveryLongitude: deliveryCoordinates?.longitude ?? null,
            });
          } catch (err: any) {
            strapi.log.warn(`[customer-profile] failed to update profile for order ${order.documentId}: ${err?.message ?? err}`);
          }
        };

        if (orderSlotConfig.enabled || restaurant.productionSettings?.enabled === true) {
          const restaurantRecord = await strapiInstance.db.query('api::restaurant.restaurant').findOne({
            where: { documentId: restaurant.documentId },
            select: ['id'],
          });
          const restaurantMetadata = strapiInstance.db.metadata.get('api::restaurant.restaurant');
          if (!restaurantRecord?.id || !restaurantMetadata?.tableName) {
            throw new Error('Could not lock the restaurant order slot capacity.');
          }

          await strapiInstance.db.transaction(async ({ trx }: { trx: any }) => {
            await strapiInstance.db
              .getConnection(restaurantMetadata.tableName)
              .where({ id: restaurantRecord.id })
              .forUpdate()
              .transacting(trx)
              .first();
            await persistOrderRecords();
          });
          await publishOrderCreated(order);
        } else {
          await persistOrderRecords();
        }
      } catch (err: any) {
        if (err instanceof OrderSlotCapacityConflict) {
          return ctx.conflict(err.message);
        }
        if (err instanceof ProductionCapacityConflict) {
          return ctx.conflict(err.message);
        }
        await notifyOrderRequestFailed('Order persistence failed.', {
          status: 500,
          error: err?.message ?? String(err),
          preOrderItems,
          orderDocumentId: order?.documentId ?? null,
        });
        throw err;
      }

      if (paymentMethod === 'card') {
        try {
          const statusUrl = getPublicOrderStatusUrl(restaurant.slug, order.documentId);
          if (paymentProvider === 'stripe') {
            const stripeSession = await createStripeCheckoutSession({
              restaurant,
              accountId: stripeConfig.mode === 'live' ? stripeConfig.accountId : undefined,
              mode: stripeConfig.mode,
              orderDocumentId: order.documentId,
              restaurantDocumentId: restaurant.documentId,
              bookosId: String(order.bookosId ?? order.documentId),
              restaurantName: String(restaurant.name ?? 'Restaurant'),
              amount: orderTotal,
              currency,
              customerEmail: guestEmail || null,
              returnUrl: statusUrl
                ? `${statusUrl}?payment=return&session_id={CHECKOUT_SESSION_ID}`
                : `${getMarketplaceUrl()}/restaurants/${encodeURIComponent(String(restaurant.slug ?? ''))}`,
            });
            paymentProviderOrderId = String(stripeSession?.id ?? '').trim();
            paymentCheckoutToken = String(stripeSession?.client_secret ?? '').trim();
            const paymentIntentId = String(stripeSession?.payment_intent?.id ?? stripeSession?.payment_intent ?? '').trim();
            if (!paymentProviderOrderId || !paymentCheckoutToken) {
              throw new Error('Stripe did not return an embedded checkout session.');
            }
            const currentOrder = await strapiInstance.documents('api::customer-order.customer-order').findOne({
              documentId: order.documentId,
              fields: ['metadata'],
            });
            order = await strapiInstance.documents('api::customer-order.customer-order').update({
              documentId: order.documentId,
              data: {
                paymentProviderOrderId,
                ...(paymentIntentId ? { paymentProviderIntentId: paymentIntentId } : {}),
                paymentProviderAccountId: stripeConfig.mode === 'live' ? stripeConfig.accountId : null,
                paymentCheckoutUrl,
                metadata: {
                  ...(currentOrder?.metadata ?? orderMetadata),
                  stripe: {
                    ...(currentOrder?.metadata?.stripe ?? {}),
                    checkoutSessionId: paymentProviderOrderId,
                    ...(paymentIntentId ? { paymentIntentId } : {}),
                    environment: stripeConfig.mode,
                    checkoutCreatedAt: new Date().toISOString(),
                  },
                },
              },
            });
          } else {
            const revolutOrder = await createRevolutOrder({
              apiKey: revolutConfig.apiKey,
              environment: revolutConfig.environment,
              amount: orderTotal,
              currency,
              description: `${restaurant.name ?? 'Restaurant'} order ${String(order.bookosId ?? order.documentId).slice(-8)}`,
              redirectUrl: statusUrl ? `${statusUrl}?payment=return` : getMarketplaceUrl(),
              merchantOrderExtRef: order.documentId,
              metadata: {
                restaurantDocumentId: restaurant.documentId,
                orderDocumentId: order.documentId,
                bookosId: order.bookosId,
                fulfillmentMethod,
                source,
              },
            });
            paymentProviderOrderId = getRevolutOrderId(revolutOrder);
            paymentCheckoutUrl = getRevolutCheckoutUrl(revolutOrder);
            paymentCheckoutToken = getRevolutOrderToken(revolutOrder);
            if (!paymentProviderOrderId || !paymentCheckoutToken) {
              throw new Error('Revolut did not return a checkout token.');
            }
            order = await strapiInstance.documents('api::customer-order.customer-order').update({
              documentId: order.documentId,
              data: {
                paymentProviderOrderId,
                paymentCheckoutUrl,
                metadata: {
                  ...orderMetadata,
                  revolut: {
                    id: paymentProviderOrderId,
                    token: paymentCheckoutToken,
                    environment: revolutConfig.environment,
                    checkoutCreatedAt: new Date().toISOString(),
                  },
                },
              },
            });
          }
        } catch (err: any) {
          const failedAt = new Date().toISOString();
          await strapiInstance.documents('api::customer-order.customer-order').update({
            documentId: order.documentId,
            data: {
              paymentStatus: 'failed',
              metadata: {
                ...orderMetadata,
                [paymentProvider]: {
                  environment: paymentProvider === 'stripe' ? stripeConfig.mode : revolutConfig.environment,
                  error: err?.message ?? String(err),
                  failedAt,
                },
              },
            },
          });
          await notifyOrderRequestFailed('Payment setup failed.', {
            status: 502,
            error: err?.message ?? String(err),
            orderDocumentId: order.documentId,
          });
          return ctx.badGateway('Card payment could not be started. Please try again or choose pay on arrival.');
        }
      }

      if (paymentMethod !== 'card') {
        await notifyOrderEvent({
          eventType: 'public_order_created',
          title: `Order succeeded - ${restaurant.name ?? restaurant.slug}`,
          message: `${fulfillmentMethod === 'delivery' ? 'Delivery' : 'Pickup'} order created successfully.`,
          restaurant,
          orderDocumentId: order.documentId,
          priority: 'high',
          tags: ['white_check_mark'],
          details: {
            source,
            fulfillmentMethod,
            asap: isAsapCollectionOrder,
            date,
            time,
            guestName,
            guestPhone,
            preOrderItems,
            deliveryFee: deliveryQuote?.deliveryFee ?? 0,
            discountAmount,
            discountCode: couponPreview?.valid ? couponPreview.code : null,
            paymentMethod,
            paymentStatus,
            paymentProvider,
            statusUrl: getPublicOrderStatusUrl(restaurant.slug, order.documentId),
          },
        });
      }

      ctx.status = 201;
      return {
        data: {
          documentId: order.documentId,
          bookosId: order.bookosId,
          date: order.date,
          time: order.time,
          people: order.people,
          status: order.status,
          entity: 'customer-order',
          deliveryDistanceKm: deliveryQuote?.distanceKm ?? 0,
          deliveryFee: deliveryQuote?.deliveryFee ?? 0,
          deliveryZoneName: deliveryQuote?.zoneName ?? null,
          deliveryMinimumOrder: deliveryQuote?.minimumOrder ?? null,
          deliveryChargePerKm: deliveryQuote?.deliveryChargePerKm ?? 0,
          deliveryFlatFee: deliveryQuote?.deliveryFlatFee ?? 0,
          paymentMethod,
          paymentStatus,
          paymentProvider,
          paymentProviderAccountId: paymentMethod === 'card' && paymentProvider === 'stripe' && stripeConfig.mode === 'live'
            ? stripeConfig.accountId
            : null,
          paymentProviderOrderId,
          paymentCheckoutUrl,
          paymentCheckoutToken,
          paymentPublicToken: paymentMethod === 'card'
            ? paymentProvider === 'revolut'
              ? revolutConfig.publicKey
              : getStripePublishableKey(stripeConfig.mode, restaurant)
            : null,
          subtotal: totals.subtotal,
          discountAmount,
          discountCode: couponPreview?.valid ? couponPreview.code : null,
          coupon: couponPreview?.valid ? {
            code: couponPreview.code,
            label: couponPreview.label,
            discountAmount,
          } : null,
          paymentAmount: orderTotal,
          paymentCurrency: currency,
          paymentEnvironment,
          total: orderTotal,
          statusUrl: getPublicOrderStatusUrl(restaurant.slug, order.documentId),
          customerNumber: daSandoOrderNumber,
          customerNumberLabel: daSandoOrderNumber ? guestName : null,
        },
      };
    }

    // Create booking
    const booking = await strapiInstance.documents('api::booking.booking').create({
      data: {
        bookosId,
        restaurant: restaurant.documentId,
        openingHour: matchingOH?.documentId ?? null,
        date,
        time,
        dateTime: dateTimeStr,
        endDateTime: endDateTimeStr,
        people: Number(people),
        duration,
        status: 'request',
        source,
        comment: message || '',
        guest: {
          name: guestName,
          email: guestEmail || null,
          phone: guestPhone || '',
          notificationSms: false,
          notificationEmail: false,
        },
        metadata,
        sendNotification: true,
        seenByRestaurant: false,
        activityAt: new Date().toISOString(),
      },
    });

    // ── Auto-assign tables from check_availability response ───────────────────
    // tableDocumentIds is a comma-separated string, e.g. "abc123" or "abc123,def456"
    // The booking-table beforeCreate lifecycle is the authoritative conflict guard.
    if (tableDocumentIds && tableDocumentIds.trim().length > 0) {
      const docIds = tableDocumentIds.split(',').map((s) => s.trim()).filter(Boolean);

      for (const tableDocId of docIds) {
        const tableRecord = await strapiInstance.documents('api::table.table').findOne({
          documentId: tableDocId,
          populate: { area: true },
        });

        if (!tableRecord) continue; // table not found — skip silently

        const area = tableRecord.area;

        await strapiInstance.documents('api::booking-table.booking-table').create({
          data: {
            booking: booking.documentId,
            table: tableDocId,
            name: tableRecord.name,
            seatsMin: tableRecord.seatsMin ?? null,
            seatsMax: tableRecord.seatsMax ?? null,
            areaSnapshot: area
              ? {
                  bookosId: area.bookosId ?? '',
                  name: area.name ?? '',
                  internalNote: area.internalNote ?? '',
                  bookingPriority: area.bookingPriority ?? 5,
                }
              : null,
          },
        });
      }
    }

    // ── Pre-order items ───────────────────────────────────────────────────────
    // Accept optional array of pre-ordered menu items submitted with the booking.
    // Shape: [{ menuItemDocumentId, variantDocumentId?, quantity?, course?, notes?, selectedOptions? }]
    const preOrderItems = parsePreOrderItems(body.preOrderItems);
    await normalizeAgentMenuReferences(strapiInstance, restaurant.documentId, preOrderItems);
    const optionValidationError = await validateAndNormalizePreOrderOptions(strapiInstance, preOrderItems);
    if (optionValidationError) return ctx.badRequest(optionValidationError);
    for (const item of preOrderItems) {
      if (!item.menuItemDocumentId) continue;
      await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').create({
        data: {
          booking: booking.documentId,
          menuItem: item.menuItemDocumentId,
          variant: item.variantDocumentId ?? null,
          quantity: item.quantity ?? 1,
          ...(item.weightGrams != null ? { weightGrams: item.weightGrams } : {}),
          course: item.course ?? 'main',
          notes: item.notes ?? '',
          selectedOptions: item.selectedOptions ?? [],
        },
      });
    }

    ctx.status = 201;
    return {
      data: {
        documentId: booking.documentId,
        bookosId: booking.bookosId,
        date: booking.date,
        time: booking.time,
        people: booking.people,
        status: booking.status,
      },
    };
  },

  async getPublicMenu(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, date, time, mode, categoryId } = ctx.query as {
      slug?: string;
      date?: string;
      time?: string;
      mode?: string;
      categoryId?: string;
    };
    const publicBase = getPublicAssetBase(ctx);

    if (!slug) return ctx.badRequest('Missing required query param: slug.');

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: slug } },
      fields: ['documentId', 'slug', 'timezoneId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (mode === 'categories') {
      const categories = await findAllDocuments(strapiInstance.documents('api::menu-category.menu-category'), {
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        fields: ['documentId', 'name', 'description', 'imageUrl', 'sortOrder'],
        sort: ['sortOrder:asc', 'name:asc'],
      });

      ctx.body = {
        data: categories.map((category: any) => toPublicMenuCategory(category, publicBase, restaurant)),
        meta: { mode: 'categories' },
      };
      return;
    }

    if (mode === 'category' && !categoryId) {
      return ctx.badRequest('Missing required query param: categoryId.');
    }

    const items = await findAllDocuments(strapiInstance.documents('api::menu-item.menu-item'), {
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        isAvailable: { $eq: true },
        deleted: { $ne: true },
        ...(mode === 'category'
          ? {
              $or: [
                { category: { documentId: { $eq: categoryId } } },
                { orderRole: { $eq: 'child_only' } },
                { category: { name: { $eqi: 'TOPPINGS' } } },
              ],
            }
          : {}),
      },
      populate: { category: true, variants: true, modifiers: true, dietaryTags: true },
      sort: ['sortOrder:asc', 'name:asc'],
    });

    ctx.body = {
      data: attachChildOnlyOptions(items).map((item: any) => toPublicMenuItem(item, publicBase, restaurant, date, time)),
      meta: {
        mode: mode === 'category' ? 'category' : 'full',
        ...(mode === 'category' ? { categoryId } : {}),
      },
    };
  },

  async getPublicAgentMenu(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, date, time, q, category, categoryId, page, pageSize } = ctx.query as {
      slug?: string;
      date?: string;
      time?: string;
      q?: string;
      category?: string;
      categoryId?: string;
      page?: string;
      pageSize?: string;
    };

    if (!slug) return ctx.badRequest('Missing required query param: slug.');

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: slug } },
      fields: ['documentId', 'slug', 'timezoneId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const items = await findAllDocuments(strapiInstance.documents('api::menu-item.menu-item'), {
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        isAvailable: { $eq: true },
        deleted: { $ne: true },
      },
      fields: ['documentId', 'name', 'description', 'basePrice', 'soldByWeight', 'minimumWeightGrams', 'estimatedWeightGramsPerPiece', 'includedComponents', 'promotionRules', 'orderRole', 'extraAppliesToCategories', 'extraAppliesToItems'],
      populate: {
        category: { fields: ['documentId', 'name'] },
        variants: { fields: ['documentId', 'name', 'priceDelta', 'isAvailable'] },
        modifiers: { fields: ['name', 'priceDelta'] },
      },
      sort: ['sortOrder:asc', 'name:asc'],
    });

    const allItems = attachChildOnlyOptions(items).filter((item: any) => !isChildOnlyMenuItem(item));
    const normalizedQuery = normalizedKey(q);
    const normalizedCategory = normalizedKey(category);
    const categoryDocumentId = typeof categoryId === 'string' && categoryId.trim() ? categoryId.trim() : '';
    const filteredItems = allItems.filter((item: any) =>
      agentMenuItemMatchesCategory(item, normalizedCategory, categoryDocumentId) &&
      agentMenuItemMatchesQuery(item, normalizedQuery),
    );
    const currentPage = Math.max(1, Math.floor(Number(page ?? 1) || 1));
    const requestedPageSize = clampAgentMenuPageSize(pageSize);
    const returnsFullMenu = !normalizedQuery && !normalizedCategory && !categoryDocumentId;
    const currentPageSize = returnsFullMenu
      ? Math.max(requestedPageSize, filteredItems.length)
      : requestedPageSize;
    const start = returnsFullMenu ? 0 : (currentPage - 1) * currentPageSize;
    const pagedItems = returnsFullMenu
      ? filteredItems
      : filteredItems.slice(start, start + currentPageSize);
    type AgentMenuCategoryMeta = { id: string | null; name: string; count: number };
    const categoryCounts = allItems.reduce((acc: Record<string, AgentMenuCategoryMeta>, item: any) => {
      const name = typeof item?.category?.name === 'string' && item.category.name.trim()
        ? item.category.name.trim()
        : 'Uncategorised';
      const key = normalizedKey(name) || 'uncategorised';
      const existing = acc[key] ?? {
        id: typeof item?.category?.documentId === 'string' ? item.category.documentId : null,
        name,
        count: 0,
      };
      existing.count += 1;
      acc[key] = existing;
      return acc;
    }, {});

    ctx.body = toCompactAgentMenuPayload(
      pagedItems,
      restaurant,
      date,
      time,
      {
        totalItems: allItems.length,
        matchedItems: filteredItems.length,
        returnedItems: pagedItems.length,
        page: returnsFullMenu ? 1 : currentPage,
        pageSize: currentPageSize,
        hasMore: !returnsFullMenu && start + pagedItems.length < filteredItems.length,
        ...(normalizedQuery ? { q } : {}),
        ...(normalizedCategory ? { category } : {}),
        ...(categoryDocumentId ? { categoryId: categoryDocumentId } : {}),
        categories: (Object.values(categoryCounts) as AgentMenuCategoryMeta[])
          .sort((a, b) => a.name.localeCompare(b.name)),
      },
    );
  },
};
