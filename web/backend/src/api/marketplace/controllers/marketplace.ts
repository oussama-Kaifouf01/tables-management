import crypto from 'node:crypto'

const RESTAURANT_UID = 'api::restaurant.restaurant' as const

function hasValidMarketplaceKey(ctx: any): boolean {
  const expected = process.env.MARKETPLACE_API_KEY?.trim()
  const supplied = String(ctx.request.headers['x-marketplace-key'] ?? '').trim()
  if (!expected || !supplied) return false
  const expectedHash = crypto.createHash('sha256').update(expected).digest()
  const suppliedHash = crypto.createHash('sha256').update(supplied).digest()
  return crypto.timingSafeEqual(expectedHash, suppliedHash)
}

function requireMarketplaceKey(ctx: any): boolean {
  if (hasValidMarketplaceKey(ctx)) return true
  ctx.status = 401
  ctx.body = { error: { status: 401, name: 'UnauthorizedError', message: 'Invalid marketplace credentials' } }
  return false
}

function numberOrNull(value: unknown): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180
  const dLat = radians(lat2 - lat1)
  const dLng = radians(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function mediaDto(media: any, publicBase: string) {
  if (!media?.url) return null
  const absolute = (url?: string) => !url ? undefined : url.startsWith('http') ? url : `${publicBase}${url}`
  return {
    url: absolute(media.url),
    formats: Object.fromEntries(Object.entries(media.formats ?? {}).map(([key, value]: [string, any]) => [key, { url: absolute(value?.url) }])),
  }
}

function restaurantDto(restaurant: any, publicBase: string, includeDetails = false) {
  const address = restaurant.address ? {
    address1: restaurant.address.address1 ?? null,
    address2: restaurant.address.address2 ?? null,
    city: restaurant.address.city ?? null,
    postalCode: restaurant.address.postalCode ?? null,
    countryCode: restaurant.address.countryCode ?? null,
    country: restaurant.address.country ?? null,
    latitude: numberOrNull(restaurant.address.latitude),
    longitude: numberOrNull(restaurant.address.longitude),
  } : null
  const config = restaurant.bookingPageConfig
  const base = {
    documentId: restaurant.documentId,
    name: restaurant.name,
    slug: restaurant.slug,
    phone: restaurant.phone ?? null,
    currency: restaurant.currency ?? 'EUR',
    languageCode: restaurant.languageCode ?? 'en',
    address,
    logo: mediaDto(config?.logo, publicBase),
    coverImage: mediaDto(config?.coverImage, publicBase),
  }
  if (!includeDetails) return base
  return {
    ...base,
    acceptAsapOrders: restaurant.acceptAsapOrders === true,
    deliveryChargePerKm: Number(restaurant.deliveryChargePerKm ?? 0),
    deliveryFlatFee: Number(restaurant.deliveryFlatFee ?? 0),
    bookingPageConfig: {
      enabled: config?.enabled === true,
      termsAndConditions: config?.termsAndConditions ?? '',
      requireTerms: config?.requireTerms !== false,
      allowReservations: config?.allowReservations !== false,
      showEmail: config?.showEmail !== false,
      requireEmail: config?.requireEmail === true,
      customQuestions: Array.isArray(config?.customQuestions) ? config.customQuestions : [],
      allowPreOrder: config?.allowPreOrder === true,
      allowCollectionOrders: config?.allowCollectionOrders === true,
      allowScheduledCollectionOrders: config?.allowScheduledCollectionOrders !== false,
      scheduledOrderLeadMinutes: Number(config?.scheduledOrderLeadMinutes ?? 30),
      logo: mediaDto(config?.logo, publicBase),
      coverImage: mediaDto(config?.coverImage, publicBase),
    },
    openingHours: (restaurant.openingHours ?? []).map((hour: any) => ({
      documentId: hour.documentId,
      mode: hour.mode,
      special: hour.special,
      name: hour.name,
      day: hour.day,
      open: hour.open,
      close: hour.close,
      openSec: hour.openSec,
      closeSec: hour.closeSec,
      endDate: hour.endDate,
      seatingActive: hour.seatingActive,
      seatingInterval: hour.seatingInterval,
      seatingDuration: hour.seatingDuration,
      useWaitlist: hour.useWaitlist,
      areas: (hour.areas ?? []).map((area: any) => ({ documentId: area.documentId })),
    })),
  }
}

async function findEnabledRestaurants(strapi: any) {
  return strapi.documents(RESTAURANT_UID).findMany({
    filters: { featureCustomerPage: true, slug: { $notNull: true } },
    populate: {
      address: true,
      bookingPageConfig: { populate: { coverImage: true, logo: true } },
      openingHours: { populate: { areas: true } },
    },
    pagination: { pageSize: 500 },
  })
}

export default {
  async listRestaurants(ctx: any) {
    if (!requireMarketplaceKey(ctx)) return
    const publicBase = String(process.env.STRAPI_PUBLIC_URL || `${ctx.request.protocol}://${ctx.request.host}`).replace(/\/$/, '')
    const query = String(ctx.query.q ?? '').trim().toLocaleLowerCase()
    const latitude = numberOrNull(ctx.query.latitude)
    const longitude = numberOrNull(ctx.query.longitude)
    const radius = Math.min(Math.max(numberOrNull(ctx.query.radiusKm) ?? 50, 1), 250)
    const restaurants = await findEnabledRestaurants(strapi)
    const data = restaurants
      .filter((restaurant: any) => restaurant.bookingPageConfig?.enabled === true)
      .map((restaurant: any) => {
        const dto: any = restaurantDto(restaurant, publicBase)
        const lat = dto.address?.latitude
        const lng = dto.address?.longitude
        const distance = latitude !== null && longitude !== null && lat !== null && lng !== null
          ? distanceKm(latitude, longitude, lat, lng)
          : null
        return { ...dto, distanceKm: distance === null ? null : Math.round(distance * 10) / 10 }
      })
      .filter((restaurant: any) => !query || [restaurant.name, restaurant.address?.city, restaurant.address?.country].some((value) => String(value ?? '').toLocaleLowerCase().includes(query)))
      .filter((restaurant: any) => latitude === null || longitude === null || restaurant.distanceKm === null || restaurant.distanceKm <= radius)
      .sort((a: any, b: any) => a.distanceKm === null ? 1 : b.distanceKm === null ? -1 : a.distanceKm - b.distanceKm)
    ctx.body = { data }
  },

  async getRestaurant(ctx: any) {
    if (!requireMarketplaceKey(ctx)) return
    const publicBase = String(process.env.STRAPI_PUBLIC_URL || `${ctx.request.protocol}://${ctx.request.host}`).replace(/\/$/, '')
    const restaurants = await findEnabledRestaurants(strapi)
    const restaurant = restaurants.find((entry: any) => entry.slug === ctx.params.slug && entry.bookingPageConfig?.enabled === true)
    if (!restaurant) return ctx.notFound('Restaurant not found')
    ctx.body = { data: restaurantDto(restaurant, publicBase, true) }
  },
}
