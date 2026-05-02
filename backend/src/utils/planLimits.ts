export type Plan = 'free' | 'pro' | 'enterprise'

export interface PlanLimits {
  /** Max manual bookings created in current calendar month. Infinity = unlimited. */
  monthlyManualBookings: number
  /** Max customer-page (source='website') bookings in current calendar month. Infinity = unlimited. */
  monthlyCustomerPageBookings: number
  /** Max SheAnswers web widget test calls ever (cumulative). Infinity = unlimited. */
  sheAnswersTestCalls: number
  /** Can a real phone number be assigned? */
  phoneNumberAllowed: boolean
  /** WhatsApp number included? */
  whatsappAllowed: boolean
  /** Monthly cap on SheAnswers phone calls. 0 = phone blocked. Infinity = unlimited. */
  sheAnswersMonthlyCallCap: number
  /** POS / order-taking agent enabled? */
  posEnabled: boolean
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    monthlyManualBookings: 100,
    monthlyCustomerPageBookings: 50,
    sheAnswersTestCalls: 5,
    phoneNumberAllowed: false,
    whatsappAllowed: false,
    sheAnswersMonthlyCallCap: 0,
    posEnabled: false,
  },
  pro: {
    monthlyManualBookings: Infinity,
    monthlyCustomerPageBookings: Infinity,
    sheAnswersTestCalls: Infinity,
    phoneNumberAllowed: true,
    whatsappAllowed: true,
    sheAnswersMonthlyCallCap: 500,
    posEnabled: true,
  },
  enterprise: {
    monthlyManualBookings: Infinity,
    monthlyCustomerPageBookings: Infinity,
    sheAnswersTestCalls: Infinity,
    phoneNumberAllowed: true,
    whatsappAllowed: true,
    sheAnswersMonthlyCallCap: Infinity,
    posEnabled: true,
  },
}

/** Returns UTC ISO start and end of the current calendar month. */
export function getMonthBoundaries(): { start: string; end: string } {
  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999))
  return { start: start.toISOString(), end: end.toISOString() }
}

/**
 * Count this month's customer requests for a restaurant split by channel.
 * - customerPage: source === 'website'
 * - manual: everything except 'website' and 'she_answers'
 * Canceled bookings are excluded.
 */
export async function getMonthlyBookingCounts(
  strapiInstance: any,
  restaurantDocumentId: string,
): Promise<{ manual: number; customerPage: number }> {
  const { start, end } = getMonthBoundaries()

  const bookings = await strapiInstance.documents('api::booking.booking').findMany({
    filters: {
      restaurant: { documentId: { $eq: restaurantDocumentId } },
      createdAt: { $gte: start, $lte: end },
      status: { $notIn: ['canceled'] },
    },
    fields: ['source'],
    pagination: { pageSize: 10000 },
  })
  const customerOrders = await strapiInstance.documents('api::customer-order.customer-order').findMany({
    filters: {
      restaurant: { documentId: { $eq: restaurantDocumentId } },
      createdAt: { $gte: start, $lte: end },
      status: { $notIn: ['canceled'] },
    },
    fields: ['source'],
    pagination: { pageSize: 10000 },
  })

  let manual = 0
  let customerPage = 0
  for (const request of [...(bookings ?? []), ...(customerOrders ?? [])]) {
    if (request.source === 'website') customerPage++
    else if (request.source !== 'she_answers') manual++
  }
  return { manual, customerPage }
}
