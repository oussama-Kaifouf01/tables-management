const attempts = new Map<string, number[]>()
const WINDOW_MS = 60 * 60 * 1000
const MAX_REQUESTS = 5
const ALLOWED_INTERESTS = new Set(['SheAnswers voice agent', 'POS', 'Tables & reservations', 'Customer portal', 'Sunmi order receiver', '24/7 support'])

const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max)

export default {
  async createPublic(ctx: any) {
    const body = ctx.request.body?.data ?? ctx.request.body ?? {}
    // Honeypot fields are visually hidden in the website form.
    if (clean(body.website, 200)) {
      ctx.status = 202
      ctx.body = { data: { received: true } }
      return
    }

    const ip = clean(ctx.request.ip || ctx.request.headers['x-forwarded-for'], 100)
    const now = Date.now()
    const recent = (attempts.get(ip) ?? []).filter((timestamp) => now - timestamp < WINDOW_MS)
    if (recent.length >= MAX_REQUESTS) return ctx.tooManyRequests('Please wait before sending another demo request.')
    recent.push(now)
    attempts.set(ip, recent)

    const name = clean(body.name, 120)
    const restaurantName = clean(body.restaurantName, 160)
    const email = clean(body.email, 254).toLowerCase()
    const phone = clean(body.phone, 60)
    const location = clean(body.location, 180)
    const preferredContactTime = clean(body.preferredContactTime, 160)
    const message = clean(body.message, 2000)
    const interests = Array.isArray(body.interests)
      ? [...new Set(body.interests.map((item: unknown) => clean(item, 80)).filter((item: string) => ALLOWED_INTERESTS.has(item)))].slice(0, 6)
      : []

    if (!name || !restaurantName || !location || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return ctx.badRequest('Name, restaurant, location and a valid email are required.')
    }

    const request = await (strapi as any).documents('api::demo-request.demo-request').create({
      data: { name, restaurantName, email, phone, location, preferredContactTime, interests, message, status: 'new', source: 'sheanswers.com' },
    })
    strapi.log.info(`[demo-request] New request ${request.documentId} for ${restaurantName}`)
    ctx.status = 201
    ctx.body = { data: { received: true } }
  },
}
