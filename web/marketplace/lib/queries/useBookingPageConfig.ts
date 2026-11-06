'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { OpeningHour } from '@/lib/types/openingHour'

export interface CustomQuestion { id: string; label: string; type: 'text' | 'select'; options?: string[]; required: boolean }
export interface PublicRestaurant {
  documentId: string; name: string; slug: string; phone?: string; currency?: string; languageCode?: string
  address?: { address1?: string; address2?: string; city?: string; postalCode?: string | number; countryCode?: string; country?: string; latitude?: number; longitude?: number }
  acceptAsapOrders?: boolean; deliveryChargePerKm?: number; deliveryFlatFee?: number; openingHours?: OpeningHour[]
  bookingPageConfig?: {
    enabled: boolean; termsAndConditions?: string; requireTerms: boolean; allowReservations: boolean; showEmail: boolean; requireEmail: boolean
    allowPreOrder: boolean; allowCollectionOrders: boolean; allowScheduledCollectionOrders: boolean; scheduledOrderLeadMinutes: number
    customQuestions?: CustomQuestion[]; coverImage?: { url: string; formats?: Record<string, { url: string }> } | null; logo?: { url: string; formats?: Record<string, { url: string }> } | null
  }
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body?.error?.message ?? 'Request failed')
  return body
}

export function usePublicRestaurant(slug: string) {
  return useQuery({ queryKey: ['publicRestaurant', slug], queryFn: async () => {
    const result = await json<{ data: PublicRestaurant }>(`/api/marketplace/restaurants/${encodeURIComponent(slug)}`)
    return { data: [result.data] }
  }, enabled: !!slug, staleTime: 5 * 60_000 })
}

export function usePublicOpeningHours(restaurantDocumentId: string | null) {
  const queryClient = useQueryClient()
  return useQuery({ queryKey: ['publicOpeningHours', restaurantDocumentId], queryFn: async () => {
    const entries = queryClient.getQueriesData<{ data: PublicRestaurant[] }>({ queryKey: ['publicRestaurant'] })
    const restaurant = entries.flatMap(([, value]) => value?.data ?? []).find((entry) => entry.documentId === restaurantDocumentId)
    return { data: restaurant?.openingHours ?? [] }
  }, enabled: !!restaurantDocumentId, staleTime: 10 * 60_000 })
}

export interface PublicOrderSettings {
  acceptAsapOrders: boolean
  deliveryChargePerKm: number
  deliveryFlatFee: number
  deliveryZones?: Array<{
    town: string
    aliases: string[]
    deliveryFee: number | null
    minimumOrder: number | null
    usesRestaurantFeeFallback?: boolean
  }>
  onlinePaymentsEnabled?: boolean
  onlinePaymentsOptional?: boolean
  onlinePaymentProvider?: 'revolut' | 'stripe'
  stripeMode?: 'test' | 'live'
  stripeEnvironment?: 'sandbox' | 'production'
  stripeAccountStatus?: 'not_connected' | 'verification_required' | 'connected'
  revolutEnvironment?: 'sandbox' | 'production'
  revolutPublicToken?: string | null
  onlinePaymentsConfigured?: boolean
}
export function usePublicOrderSettings(slug: string) {
  return useQuery({ queryKey: ['publicOrderSettings', slug], queryFn: () => json<PublicOrderSettings>(`/api/public/order-settings?slug=${encodeURIComponent(slug)}`), enabled: !!slug, staleTime: 60_000 })
}
export function fetchPublicDeliveryQuote(slug: string, latitude: number, longitude: number, address?: string) {
  const query = new URLSearchParams({ slug, latitude: String(latitude), longitude: String(longitude) })
  if (address?.trim()) query.set('address', address.trim())
  return json<any>(`/api/public/delivery-quote?${query.toString()}`)
}

export interface PublicCouponPreview {
  valid: true
  code: string
  label: string
  discountType: 'percentage' | 'fixed_amount' | 'free_delivery'
  discountValue: number
  discountAmount: number
  subtotal: number
  eligibleSubtotal?: number
  appliesToMenu?: 'all' | 'categories' | 'items'
  deliveryFee: number
  total: number
  currency?: string
}

export function validatePublicCoupon(payload: {
  restaurantSlug: string
  code: string
  fulfillmentMethod: 'pickup' | 'delivery'
  deliveryFee?: number
  preOrderItems: Array<{
    menuItemDocumentId: string
    quantity: number
    notes?: string
    selectedOptions?: Array<{ name: string; quantity?: number; group?: string; priceDelta?: number }>
  }>
}) {
  return json<{ data: PublicCouponPreview }>('/api/public/coupons/validate', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function useCreatePublicRequest() {
  return useMutation({ mutationFn: (payload: any) => json<any>(`/api/public/${payload.bookingKind === 'order' ? 'orders' : 'reservations'}`, { method: 'POST', body: JSON.stringify(payload) }) })
}
