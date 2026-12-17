import { translateUi } from '@/lib/uiTranslation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut } from '@/lib/strapi'
import { toast } from 'sonner'

export type Plan = 'free' | 'pro' | 'enterprise'
export type POSMode = 'integrated' | 'standalone' | 'hybrid' | 'slot_driven' | 'order_receiver'

export interface DeliveryZone {
  town: string
  aliases?: string[]
  postalCodes?: string[]
  deliveryFee: number | string | null
  minimumOrder: number | string | null
  center?: { latitude: number; longitude: number } | null
  radiusKm?: number | null
  polygon?: Array<{ latitude: number; longitude: number }>
}

export interface Restaurant {
  id: number
  documentId: string
  bookosId: string
  name: string
  slug: string
  email?: string
  phone?: string
  currency?: string
  receiptLayouts?: ReceiptLayoutDefinition[]
  activeReceiptLayoutId?: string | null
  languageCode?: string
  timezoneId?: string
  onboardingCompleted: boolean
  featureSheAnswers?: boolean
  featureCustomerPage?: boolean
  featurePOS?: boolean
  posMode?: POSMode
  productionSettings?: {
    enabled?: boolean
    destinationKey?: string
    intervalMinutes?: number
    capacityPerSlot?: number
    startTime?: string
    endTime?: string
    preparationMinutes?: number
    packagingMinutes?: number
    allowOverbooking?: boolean
    itemWeights?: Record<string, number>
    variantWeights?: Record<string, number>
  } | null
  sheAnswersTargetPosDeviceId?: string | null
  posNumberingEnabled?: boolean
  posNumberingMode?: 'shared' | 'per_terminal'
  acceptAsapOrders?: boolean
  asapAvailabilityMode?: 'schedule' | 'manual_on' | 'manual_off'
  asapManualUntil?: string | null
  deliveryChargePerKm?: number | string
  deliveryFlatFee?: number | string
  deliveryMinimumFee?: number | string
  deliveryMaxDistanceKm?: number | string
  roundDeliveryFeeToNearestEuro?: boolean
  deliveryZones?: DeliveryZone[] | null
  onlinePaymentsEnabled?: boolean
  onlinePaymentsOptional?: boolean
  onlinePaymentProvider?: 'revolut' | 'stripe'
  stripeEnvironment?: 'sandbox' | 'production'
  revolutEnvironment?: 'sandbox' | 'production'
  revolutProductionApiKey?: string
  revolutProductionPublicKey?: string
  revolutSandboxConfigured?: boolean
  revolutProductionConfigured?: boolean
  revolutSandboxPublicConfigured?: boolean
  revolutProductionPublicConfigured?: boolean
  stripeStatus?: {
    mode: 'test' | 'live'
    platformConfigured: boolean
    webhookConfigured: boolean
    accountStatus: 'not_connected' | 'verification_required' | 'connected'
    connected: boolean
    chargesEnabled: boolean
    payoutsEnabled: boolean
    detailsSubmitted: boolean
    countryCode: string | null
  }
  elevenlabsAgentId?: string
  elevenlabsPhoneNumberId?: string
  sheAnswersPhoneNumber?: string
  elevenlabsKnowledgeBaseId?: string
  sheAnswersAllowBookings?: boolean
  sheAnswersAllowOrders?: boolean
  plan?: Plan
  sheAnswersTestCallsUsed?: number
  ticketLogo?: {
    id: number
    url: string
    formats?: Record<string, { url: string }>
  } | null
  address?: {
    address1?: string
    address2?: string
    address3?: string
    city?: string
    postalCode?: string
    countryCode?: string
    country?: string
    latitude?: number | string
    longitude?: number | string
  }
}

export interface ReceiptLayoutDefinition {
  id: string
  name: string
  paperWidthMm: 58 | 80
  renderer: 'native-v1' | 'bitmap-v1'
  template: 'classic' | 'category_grouped' | 'category_grouped_prices' | 'large_text' | 'large_text_compact_prices' | 'per_uncountable_qty' | 'fish_market'
  config: {
    preset?: 'default' | 'lamalfitana_style' | 'lamalfitana_exact'
    contentWidthPx: number
    fontSizePx: number
    lineHeightPx: number
    paddingPx: number
    ruleThicknessPx: number
    showLogo: boolean
  }
}

export interface UsageStat {
  used: number
  limit: number | null  // null = unlimited
}

export interface MyUsage {
  plan: Plan
  currentPeriod: { year: number; month: number }
  usage: {
    manualBookings: UsageStat
    customerPageBookings: UsageStat
    sheAnswersTestCalls: UsageStat
  }
  features: {
    phoneNumberAllowed: boolean
    whatsappAllowed: boolean
    sheAnswersMonthlyCallCap: number | null
    posEnabled: boolean
  }
}

export function useRestaurants() {
  return useQuery({
    queryKey: ['restaurants'],
    queryFn: () => strapiGet<Restaurant[]>('/api/restaurants', { populate: { address: true } }),
    staleTime: 10 * 60_000,
  })
}

export function useMyRestaurant() {
  return useQuery({
    queryKey: ['my-restaurant'],
    queryFn: () => strapiGet<Restaurant[]>('/api/restaurants/me', { populate: { address: true, ticketLogo: true } }),
    staleTime: 10 * 60_000,
  })
}

export function useCreateRestaurant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Restaurant> & { bookosId: string; name: string }) =>
      strapiPost<Restaurant>('/api/restaurants', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
      toast.success(translateUi("Restaurant created"))
    },
    onError: () => toast.error(translateUi("Failed to create restaurant")),
  })
}

export function useUpdateRestaurant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<Restaurant>) =>
      strapiPut<Restaurant>(`/api/restaurants/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
    },
    onError: () => toast.error(translateUi("Failed to update restaurant")),
  })
}

export function useUpdateReceiptLayouts() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string; receiptLayouts: ReceiptLayoutDefinition[]; activeReceiptLayoutId: string }) =>
      strapiPut<{ receiptLayouts: ReceiptLayoutDefinition[]; activeReceiptLayoutId: string }>(`/api/restaurants/${documentId}/receiver-receipt-settings`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
      toast.success(translateUi("Receipt layouts saved"))
    },
    onError: (error: any) => toast.error(error?.message ?? translateUi("Could not save receipt layouts")),
  })
}

export function useConnectStripe() {
  return useMutation({
    mutationFn: (environment: 'sandbox' | 'production') =>
      strapiPost<{ url: string; mode: 'test' | 'live' }>('/api/restaurants/me/stripe/connect', { environment }),
    onSuccess: (response) => {
      const url = response.data?.url
      if (url) window.location.assign(url)
    },
    onError: (error: any) => toast.error(error?.message ?? translateUi("Could not start Stripe onboarding")),
  })
}

export function useRefreshStripeStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => strapiPost('/api/restaurants/me/stripe/refresh', {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
      toast.success(translateUi("Stripe account status refreshed"))
    },
    onError: (error: any) => toast.error(error?.message ?? translateUi("Could not refresh Stripe account status")),
  })
}

export function useMyUsage() {
  return useQuery({
    queryKey: ['my-restaurant-usage'],
    queryFn: () => strapiGet<MyUsage>('/api/restaurants/me/usage'),
    staleTime: 2 * 60_000,
  })
}
