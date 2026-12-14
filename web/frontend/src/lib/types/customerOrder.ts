import type { BookingSource, Guest } from './booking'
import type { BookingPreOrderItem } from './pos'

export type CustomerOrderStatus =
  | 'request'
  | 'approved'
  | 'arrived'
  | 'in_delivery'
  | 'left'
  | 'no_show'
  | 'canceled'

export type FulfillmentMethod = 'pickup' | 'delivery'
export type CustomerOrderPaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'partially_refunded' | 'refunded'

export interface CustomerOrder {
  id: number
  documentId: string
  bookosId: string
  date: string
  time: string
  dateTime: string
  endDateTime: string
  people: number
  duration: number
  status: CustomerOrderStatus
  source: BookingSource
  fulfillmentMethod: FulfillmentMethod
  asap: boolean
  deliveryAddress?: string | null
  deliveryLocation?: string | null
  deliveryLatitude?: number | string | null
  deliveryLongitude?: number | string | null
  deliveryDistanceKm?: number | string | null
  deliveryFee?: number | string | null
  deliveryChargePerKm?: number | string | null
  deliveryFlatFee?: number | string | null
  subtotal?: number | string | null
  total?: number | string | null
  paymentMethod?: 'pay_on_arrival' | 'card'
  paymentStatus?: CustomerOrderPaymentStatus
  paymentProvider?: 'none' | 'revolut' | 'stripe' | string
  paymentAmount?: number | string | null
  paymentRefundedAmount?: number | string | null
  paymentCurrency?: string | null
  discountAmount?: number | string | null
  discountCode?: string | null
  languageCode?: string
  comment?: string
  note?: string
  noteAuthor?: string
  referrer?: string
  metadata?: Record<string, unknown>
  sendNotification: boolean
  seenByRestaurant: boolean
  internalId?: string
  activityAt: string
  estimatedReadyMinutes?: number | null
  guest?: Guest
  preOrderItems?: BookingPreOrderItem[]
  openingHour?: { id: number; bookosId: string; name?: string }
  restaurant?: { id: number; documentId?: string; name: string }
  createdAt: string
  updatedAt: string
}

export interface CustomerOrderFilters {
  date?: string
  dateFrom?: string
  dateTo?: string
  status?: CustomerOrderStatus[]
  source?: BookingSource
  search?: string
  page?: number
  pageSize?: number
}
