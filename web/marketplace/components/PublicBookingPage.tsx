'use client'
import { translateUi, useUiLanguage } from '@/lib/uiTranslation'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import RevolutCheckout from '@revolut/checkout'
import type { Mode as RevolutMode, RevolutCheckoutCardField } from '@revolut/checkout'
import { loadStripe, type StripeEmbeddedCheckout } from '@stripe/stripe-js'
import { useTranslation } from 'react-i18next'
import i18next, { applyRTL } from '@/lib/i18n'
import {
  Users,
  Calendar,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  Check,
  AlertCircle,
  ShoppingCart,
  Plus,
  Minus,
  Package,
  UtensilsCrossed,
  Bike,
  LocateFixed,
  Loader2,
  XCircle,
  Timer,
  Phone,
  X,
  MapPin,
  CreditCard,
  Wallet,
  Trash2,
  Milk,
  Wheat,
  Wine,
  Sprout,
  CircleDot,
  Flower2,
  Nut,
  AlertTriangle,
  TicketPercent,
  type LucideIcon,
} from 'lucide-react'
import { addDays, startOfWeek } from 'date-fns'
import { format } from '@/lib/date'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  GoogleLocationPicker,
  googleMapsUrl,
  type LocationSelection,
} from '@/components/maps/GoogleLocationPicker'
import {
  usePublicRestaurant,
  usePublicOpeningHours,
  usePublicOrderSettings,
  useCreatePublicRequest,
  fetchPublicDeliveryQuote,
  validatePublicCoupon,
  type PublicCouponPreview,
  type CustomQuestion,
} from '@/lib/queries/useBookingPageConfig'
import { openingHourMatchesSchedule, type OpeningHourSchedule } from '@/lib/types/openingHour'
import { isDateOpen, getSlotsForDate } from '@/lib/utils/availability'
import { STRAPI_BASE_URL as STRAPI_URL } from '@/config/api'
import { trackPwaInstall } from '@/lib/pwaInstallTracking'

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3 | 4 | 5
type CollectionStep = 1 | 2 | 3 | 4
type Mode = 'reservation' | 'collection' | null
type FulfillmentMethod = 'pickup' | 'delivery'
type CollectionOrderStatus = 'request' | 'approved' | 'arrived' | 'in_delivery' | 'left' | 'canceled'
type PaymentMethod = 'pay_on_arrival' | 'card'
type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded'
type GoogleAddressComponent = NonNullable<LocationSelection['addressComponents']>[number]
type RevolutBillingAddress = {
  countryCode: any
  postcode: string
  region?: string
  city?: string
  streetLine1?: string
  streetLine2?: string
}

const REVOLUT_BUTTON_STYLE = {
  variant: 'light-outlined',
  radius: 'small',
  action: 'pay',
  cashback: false,
} as const

const DIETARY_ICON_MAP: Record<string, LucideIcon> = {
  Milk,
  Wheat,
  Wine,
  Sprout,
  CircleDot,
  Flower2,
  Nut,
  AlertTriangle,
}

type SelectedMenuOption = {
  name: string
  quantity?: number
  group?: string
  priceDelta?: number
}

type ChoiceSelectionMap = Record<string, string | string[]>

type PublicOrderCartItem = {
  cartItemKey?: string
  menuItemDocumentId: string
  quantity: number
  weightGrams?: number
  name: string
  price: number
  basePrice?: number
  optionTotal?: number
  notes?: string
  selectedOptions?: SelectedMenuOption[]
}

type PersistedPublicOrder = {
  documentId: string
  bookosId: string
  statusUrl?: string | null
  date: string
  time: string
  fulfillmentMethod: FulfillmentMethod
  asap: boolean
  status: CollectionOrderStatus
  estimatedReadyMinutes: number | null
  estimatedReadyAt: string | null
  subtotal?: number
  deliveryDistanceKm?: number
  deliveryFee?: number
  deliveryChargePerKm?: number
  deliveryFlatFee?: number
  paymentMethod?: PaymentMethod
  paymentStatus?: PaymentStatus
  paymentProvider?: 'none' | 'revolut' | string | null
  paymentProviderAccountId?: string | null
  paymentCheckoutUrl?: string | null
  paymentCheckoutToken?: string | null
  paymentPublicToken?: string | null
  paymentAmount?: number
  paymentCurrency?: string | null
  paidAt?: string | null
  discountAmount?: number
  discountCode?: string | null
  coupon?: { code: string; label?: string; discountAmount: number } | null
  total: number
  itemCount: number
  items: PublicOrderCartItem[]
  createdAt: string
}

type PublicOrderDraft = {
  version: 1
  mode: Mode
  step: Step
  collectionStep: CollectionStep
  collectionFulfillment: FulfillmentMethod
  collectionAsap: boolean
  people: number
  date: string
  time: string
  tableDocumentIds: string
  preOrderItems: PublicOrderCartItem[]
  deliveryAddress?: string
  deliveryLocation?: string
  deliveryCoords?: { latitude: number; longitude: number } | null
  paymentMethod?: PaymentMethod
  couponCode?: string
  formValues: Partial<ContactForm>
  updatedAt: string
}

function StripeEmbeddedCheckout({
  clientSecret,
  publishableKey,
  accountId,
  onComplete,
  onError,
}: {
  clientSecret: string
  publishableKey: string
  accountId?: string | null
  onComplete: () => void
  onError: (message: string) => void
}) {
  useUiLanguage()

  const targetRef = useRef<HTMLDivElement | null>(null)
  const checkoutRef = useRef<StripeEmbeddedCheckout | null>(null)
  const onCompleteRef = useRef(onComplete)
  const onErrorRef = useRef(onError)

  useEffect(() => {
    onCompleteRef.current = onComplete
    onErrorRef.current = onError
  }, [onComplete, onError])

  useEffect(() => {
    if (!targetRef.current) return
    let disposed = false

    const mount = async () => {
      try {
        const stripe = await loadStripe(publishableKey, accountId ? { stripeAccount: accountId } : undefined)
        if (!stripe) throw new Error(translateUi("Stripe Checkout could not be loaded."))
        const checkout = await stripe.createEmbeddedCheckoutPage({
          clientSecret,
          onComplete: () => onCompleteRef.current(),
        })
        if (disposed || !targetRef.current) {
          checkout.destroy()
          return
        }
        checkoutRef.current = checkout
        checkout.mount(targetRef.current)
      } catch (error) {
        if (!disposed) onErrorRef.current(error instanceof Error ? error.message : 'Stripe Checkout could not be loaded.')
      }
    }

    void mount()
    return () => {
      disposed = true
      checkoutRef.current?.destroy()
      checkoutRef.current = null
    }
  }, [accountId, clientSecret, publishableKey])

  return <div ref={targetRef} className="min-h-[420px] w-full" />
}

function resolvePublicMenuImage(imageUrl?: string | null) {
  const value = imageUrl?.trim()
  if (!value) return null
  if (/^(https?:|data:|blob:)/i.test(value)) return value
  if (value.startsWith('/')) return `${STRAPI_URL.replace(/\/$/, '')}${value}`
  return value
}

const PUBLIC_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ar', label: 'العربية' },
] as const
const PUBLIC_INPUT_CLASS =
  'border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:ring-gray-900/10'

function getPersistedOrderKey(slug: string) {
  return `public-order-status:${slug}`
}

function getPublicOrderDraftKey(slug: string) {
  return `public-order-draft:${slug}`
}

function readPersistedOrder(slug: string): PersistedPublicOrder | null {
  if (!slug || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(getPersistedOrderKey(slug))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedPublicOrder>
    if (!parsed.documentId || !parsed.date || !parsed.time) return null
    return parsed as PersistedPublicOrder
  } catch {
    return null
  }
}

function writePersistedOrder(slug: string, order: PersistedPublicOrder | null) {
  if (!slug || typeof window === 'undefined') return
  try {
    const key = getPersistedOrderKey(slug)
    if (!order) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(order))
  } catch {
    // Storage can be unavailable in private browsing; status tracking still works in memory.
  }
}

function paymentTrackingSnapshot(order: PersistedPublicOrder) {
  return JSON.stringify({
    paymentMethod: order.paymentMethod ?? null,
    paymentStatus: order.paymentStatus ?? null,
    paymentProvider: order.paymentProvider ?? null,
    paymentCheckoutUrl: order.paymentCheckoutUrl ?? null,
    paymentCheckoutToken: order.paymentCheckoutToken ?? null,
    paymentAmount: order.paymentAmount ?? null,
    paymentCurrency: order.paymentCurrency ?? null,
    paidAt: order.paidAt ?? null,
    discountAmount: order.discountAmount ?? null,
    discountCode: order.discountCode ?? null,
    coupon: order.coupon ?? null,
    total: order.total,
  })
}

function applyPaymentPayloadToPersistedOrder(
  order: PersistedPublicOrder,
  payload: any,
): PersistedPublicOrder {
  return {
    ...order,
    paymentMethod: payload.paymentMethod === 'card' ? 'card' : 'pay_on_arrival',
    paymentStatus:
      payload.paymentStatus === 'paid' ||
      payload.paymentStatus === 'pending' ||
      payload.paymentStatus === 'failed' ||
      payload.paymentStatus === 'refunded'
        ? payload.paymentStatus
        : order.paymentStatus,
    paymentProvider: payload.paymentProvider ?? order.paymentProvider,
    paymentCheckoutUrl: payload.paymentCheckoutUrl ?? order.paymentCheckoutUrl,
    paymentCheckoutToken: payload.paymentCheckoutToken ?? order.paymentCheckoutToken,
    paymentAmount: payload.paymentAmount == null ? order.paymentAmount : Number(payload.paymentAmount),
    paymentCurrency: payload.paymentCurrency ?? order.paymentCurrency,
    paidAt: payload.paidAt ?? order.paidAt,
    discountAmount: payload.discountAmount == null ? order.discountAmount : Number(payload.discountAmount),
    discountCode: payload.discountCode ?? order.discountCode ?? null,
    coupon: payload.coupon ?? order.coupon ?? null,
    total: Number(payload.total ?? order.total),
  }
}

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  england: 'GB',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  scotland: 'GB',
  wales: 'GB',
  ireland: 'IE',
  italy: 'IT',
  italia: 'IT',
  france: 'FR',
  spain: 'ES',
  espana: 'ES',
  españa: 'ES',
  germany: 'DE',
  deutschland: 'DE',
  morocco: 'MA',
  maroc: 'MA',
}

function normalizeCountryCode(value: unknown): string | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (/^[a-z]{2}$/i.test(raw)) return raw.toUpperCase()
  return COUNTRY_NAME_TO_CODE[raw.toLowerCase()] ?? null
}

function extractPostcode(address: string, countryCode: string) {
  const value = address.trim()
  if (countryCode === 'GB') {
    return value.match(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i)?.[0]?.toUpperCase() ?? null
  }
  if (countryCode === 'IE') {
    return value.match(/\b[A-Z]\d{2}\s?[A-Z0-9]{4}\b/i)?.[0]?.toUpperCase() ?? null
  }
  return value.match(/\b\d{4,6}\b/)?.[0] ?? null
}

function buildRestaurantBillingAddress(restaurantAddress: any): RevolutBillingAddress | undefined {
  if (!restaurantAddress) return undefined

  const addressParts = [restaurantAddress.address1, restaurantAddress.address2, restaurantAddress.address3]
    .flatMap((value) => String(value ?? '').split(','))
    .map((part) => part.trim())
    .filter(Boolean)
  const addressText = addressParts.join(', ')
  const restaurantCountryCode =
    normalizeCountryCode(restaurantAddress.countryCode) ??
    normalizeCountryCode(restaurantAddress.country) ??
    normalizeCountryCode(addressParts[addressParts.length - 1])
  if (!restaurantCountryCode) return undefined

  // Some tenants stored a full formatted address in address1 instead of splitting
  // the street, city, and postcode into their dedicated fields.
  const postcodeFromAddress = extractPostcode(addressText, restaurantCountryCode) ?? ''
  const postcode = postcodeFromAddress || String(restaurantAddress.postalCode ?? '').trim()
  const postcodePartIndex = postcodeFromAddress
    ? addressParts.findIndex((part) => part.toUpperCase().includes(postcodeFromAddress.toUpperCase()))
    : -1
  const cityFromAddressPart = postcodePartIndex >= 0
    ? addressParts[postcodePartIndex]
        .replace(new RegExp(postcodeFromAddress.replace(/\s+/g, '\\s*'), 'i'), '')
        .replace(/\b(?:IE|IT|MA|GB|FR|ES|DE)\b$/i, '')
        .trim()
    : ''
  const inferredCity = cityFromAddressPart || (postcodePartIndex > 0 ? addressParts[postcodePartIndex - 1] : '')
  const cityFromAddress = restaurantCountryCode === 'IT'
    ? inferredCity.replace(/\s+[A-Z]{2}$/i, '').trim()
    : inferredCity
  const city = String(restaurantAddress.city ?? '').trim() || cityFromAddress

  let streetLine1 = String(restaurantAddress.address1 ?? '').trim()
  if (postcodePartIndex > 0) {
    const streetParts = cityFromAddressPart
      ? addressParts.slice(0, postcodePartIndex)
      : addressParts.slice(0, 1)
    streetLine1 = streetParts.join(', ')
  } else if (!postcodeFromAddress) {
    streetLine1 = [restaurantAddress.address1, restaurantAddress.address2]
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
      .join(', ')
  }

  return postcode && city && streetLine1
    ? { countryCode: restaurantCountryCode, postcode, city, streetLine1 }
    : undefined
}

function buildRevolutBillingAddress(
  deliveryAddress: unknown,
  restaurantAddress: any,
  deliveryAddressComponents?: GoogleAddressComponent[],
  fulfillmentMethod: FulfillmentMethod = 'pickup',
): RevolutBillingAddress | undefined {
  if (fulfillmentMethod === 'delivery') {
    const componentValue = (type: string, shortName = false) => {
      const component = deliveryAddressComponents?.find((item) => item.types.includes(type))
      return String(shortName ? component?.short_name ?? '' : component?.long_name ?? '').trim()
    }
    const countryCode = normalizeCountryCode(componentValue('country', true))
    const postcode = [componentValue('postal_code'), componentValue('postal_code_suffix')]
      .filter(Boolean)
      .join('-')
    const city =
      componentValue('locality') ||
      componentValue('postal_town') ||
      componentValue('administrative_area_level_2') ||
      componentValue('sublocality_level_1')
    const streetNumber = componentValue('street_number')
    const route = componentValue('route')
    const streetLine1 = [streetNumber, route].filter(Boolean).join(' ') ||
      componentValue('premise') ||
      componentValue('street_address')
    const region = componentValue('administrative_area_level_1') || undefined

    if (countryCode && postcode && city && streetLine1) {
      return { countryCode, postcode, city, streetLine1, region }
    }

    const address = String(deliveryAddress ?? '').trim()
    if (!address || /^https?:\/\//i.test(address)) return undefined

    const parts = address.split(',').map((part) => part.trim()).filter(Boolean)
    const textCountryCode = normalizeCountryCode(parts[parts.length - 1])
    if (!textCountryCode) return undefined

    const textPostcode = extractPostcode(address, textCountryCode)
    if (!textPostcode) return undefined

    const postcodePartIndex = parts.findIndex((part) => part.toUpperCase().includes(textPostcode.toUpperCase()))
    const cityFromPostcodePart = postcodePartIndex >= 0
      ? parts[postcodePartIndex].replace(new RegExp(textPostcode.replace(/\s+/g, '\\s*'), 'i'), '').trim()
      : ''
    const textCity = cityFromPostcodePart || (postcodePartIndex > 0 ? parts[postcodePartIndex - 1] : '')
    const textStreet = parts.find((part) =>
      part.toUpperCase() !== textPostcode.toUpperCase() &&
      !part.toUpperCase().includes(textPostcode.toUpperCase()) &&
      normalizeCountryCode(part) == null,
    )

    if (!textCity || !textStreet) return undefined
    return { countryCode: textCountryCode, postcode: textPostcode, city: textCity, streetLine1: textStreet }
  }

  return buildRestaurantBillingAddress(restaurantAddress)
}

function readPublicOrderDraft(slug: string): PublicOrderDraft | null {
  if (!slug || typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(getPublicOrderDraftKey(slug))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PublicOrderDraft>
    if (parsed.version !== 1) return null
    return parsed as PublicOrderDraft
  } catch {
    return null
  }
}

function writePublicOrderDraft(slug: string, draft: PublicOrderDraft | null) {
  if (!slug || typeof window === 'undefined') return
  try {
    const key = getPublicOrderDraftKey(slug)
    if (!draft) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Draft restore is a convenience; private browsing can continue without it.
  }
}

function formatCountdown(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function normalizeMenuCategoryName(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function getPublicMenuCategoryPriority(category: any) {
  const name = normalizeMenuCategoryName(category?.name)
  if (/(starter|appet|antipast|entree|tapas|small|rosticceria|salad|salade|insalat|soup|zupp)/.test(name)) return 10
  if (/(breakfast|brunch)/.test(name)) return 20
  if (/(main|plat|pasta|pizza|pizze|burger|kebab|sandwich|wrap|grill|meat|fish|seafood)/.test(name)) return 40
  if (/(side|contorni|extra|sauce|dip)/.test(name)) return 60
  if (/(dessert|sweet|dolci|cake|ice cream|gelato)/.test(name)) return 80
  if (/(drink|drinks|beverage|bibite|boisson|wine|beer|cocktail|coffee|cafe|tea|juice|water|soda|soft)/.test(name)) return 100
  return 50
}

function sortPublicMenuCategories(categories: any[]) {
  return categories.slice().sort((a, b) => {
    const priorityDiff = getPublicMenuCategoryPriority(a) - getPublicMenuCategoryPriority(b)
    if (priorityDiff !== 0) return priorityDiff
    const sortDiff = Number(a?.sortOrder ?? 0) - Number(b?.sortOrder ?? 0)
    if (sortDiff !== 0) return sortDiff
    return String(a?.name ?? '').localeCompare(String(b?.name ?? ''))
  })
}

function buildPublicMenuCategories(items: any[]) {
  const categories = Array.from(
    new Map(
      items
        .filter((item: any) => item.category)
        .map((item: any) => [item.category.documentId, item.category]),
    ).values(),
  )
  return sortPublicMenuCategories(categories as any[])
}

// ─── Form schema ──────────────────────────────────────────────────────────────

function buildContactSchema(
  showEmail: boolean,
  requireEmail: boolean,
  questions: CustomQuestion[],
  requireTerms: boolean,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  const base = {
    name: z.string().min(1, t('publicBooking.errors.nameRequired')),
    phone: z.string().min(1, t('publicBooking.errors.phoneRequired')),
    email: showEmail
      ? requireEmail
        ? z.string().email(t('publicBooking.errors.emailInvalid')).min(1, t('publicBooking.errors.emailRequired'))
        : z.string().email(t('publicBooking.errors.emailInvalid')).optional().or(z.literal(''))
      : z.string().optional(),
    message: z.string().optional(),
    deliveryAddress: z.string().optional(),
    deliveryLocation: z.string().optional(),
    acceptedTerms: requireTerms
      ? z.literal(true, { message: t('publicBooking.errors.termsRequired') })
      : z.boolean().optional(),
  }
  const customShape: Record<string, z.ZodTypeAny> = {}
  for (const q of questions) {
    customShape[`q_${q.id}`] = q.required
      ? z.string().min(1, t('publicBooking.errors.fieldRequired', { label: q.label }))
      : z.string().optional()
  }
  return z.object({ ...base, ...customShape })
}

type ContactForm = {
  name: string
  phone: string
  email?: string
  message?: string
  deliveryAddress?: string
  deliveryLocation?: string
  acceptedTerms: true
  [key: string]: unknown
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StepIndicator({
  labels,
  visualStep,
  summary,
}: {
  labels: string[]
  visualStep: number
  summary?: React.ReactNode
}) {
  useUiLanguage()

  const currentLabel = labels[Math.max(0, Math.min(labels.length - 1, visualStep - 1))]

  return (
    <div className="mb-2 flex shrink-0 items-center justify-between gap-3 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-500 lg:mb-4 lg:py-2">
      <div className="min-w-0 flex-1 overflow-x-auto scrollbar-none">
        {summary ?? (
          <span className="block truncate font-medium text-gray-800">
            {currentLabel}
          </span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        {labels.map((_, i) => {
        const n = i + 1
        const done = visualStep > n
        const active = visualStep === n
        return (
          <span
            key={n}
            className={`h-2 rounded-full transition-all ${
              done || active ? 'w-5 bg-gray-900' : 'w-2 bg-gray-200'
            }`}
            aria-label={translateUi("{{value0}} step {{value1}}", { value0: active ? translateUi("Current") : done ? translateUi("Completed") : translateUi("Upcoming"), value1: n })}
          />
        )
      })}
      </div>
    </div>
  )
}

function FullWidthBottomSheet({
  open,
  onClose,
  children,
  className = '',
  contentClassName = '',
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  className?: string
  contentClassName?: string
}) {
  useUiLanguage()

  const [desktopSheet, setDesktopSheet] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(min-width: 1024px)')
    const update = () => setDesktopSheet(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`fixed inset-0 z-50 flex items-end bg-black/45 lg:items-stretch lg:justify-end ${className}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <button
            type="button"
            aria-label={translateUi("Close")}
            className="absolute inset-0 cursor-default"
            onClick={onClose}
          />
          <motion.div
            className={`relative flex h-[90dvh] max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl lg:h-dvh lg:max-h-dvh lg:w-[min(480px,42vw)] lg:rounded-l-[28px] lg:rounded-tr-none ${contentClassName}`}
            initial={desktopSheet ? { x: '100%', y: 0 } : { x: 0, y: '100%' }}
            animate={{ x: 0, y: 0 }}
            exit={desktopSheet ? { x: '100%', y: 0 } : { x: 0, y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          >
            <div className="mx-auto mt-3 h-1 w-11 shrink-0 rounded-full bg-gray-200 lg:hidden" />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ─── Date picker ──────────────────────────────────────────────────────────────

function RevolutLightCheckout({
  orderToken,
  publicToken,
  environment,
  name,
  email,
  billingAddress,
  amount,
  currency,
  onSuccess,
  onError,
}: {
  orderToken: string
  publicToken: string
  environment: 'sandbox' | 'production'
  name: string
  email?: string
  billingAddress?: RevolutBillingAddress
  amount: number
  currency: string
  onSuccess: (orderId?: string) => void
  onError: (message: string) => void
}) {
  useUiLanguage()

  const cardTargetRef = useRef<HTMLDivElement | null>(null)
  const revolutPayTargetRef = useRef<HTMLDivElement | null>(null)
  const applePayTargetRef = useRef<HTMLDivElement | null>(null)
  const googlePayTargetRef = useRef<HTMLDivElement | null>(null)
  const cardFieldRef = useRef<Pick<RevolutCheckoutCardField, 'submit' | 'destroy'> | null>(null)
  const paymentsModuleRef = useRef<{ destroy: () => void } | null>(null)
  const paymentRequestInstancesRef = useRef<Array<{ destroy: () => void }>>([])
  const onSuccessRef = useRef(onSuccess)
  const onErrorRef = useRef(onError)
  const [cardFieldReady, setCardFieldReady] = useState(false)
  const [revolutPayReady, setRevolutPayReady] = useState(false)
  const [applePayAvailable, setApplePayAvailable] = useState(false)
  const [googlePayAvailable, setGooglePayAvailable] = useState(false)
  const [walletAvailabilityChecked, setWalletAvailabilityChecked] = useState(false)
  const [checkoutLoading, setCheckoutLoading] = useState(true)
  const [cardSubmitting, setCardSubmitting] = useState(false)
  const [checkoutEmail, setCheckoutEmail] = useState(email?.trim() ?? '')
  const [emailError, setEmailError] = useState<string | null>(null)

  useEffect(() => {
    onSuccessRef.current = onSuccess
    onErrorRef.current = onError
  }, [onError, onSuccess])

  useEffect(() => {
    setCheckoutEmail(email?.trim() ?? '')
  }, [email])

  useEffect(() => {
    if (!cardTargetRef.current || !revolutPayTargetRef.current || !applePayTargetRef.current || !googlePayTargetRef.current || !orderToken || !publicToken) return

    let destroyed = false
    const mode: RevolutMode = environment === 'production' ? 'prod' : 'sandbox'
    setCheckoutLoading(true)
    setCardFieldReady(false)
    setRevolutPayReady(false)
    setApplePayAvailable(false)
    setGooglePayAvailable(false)
    setWalletAvailabilityChecked(false)
    paymentRequestInstancesRef.current = []

    const initializePaymentMethods = async () => {
      const initializationErrors: string[] = []

      try {
        const checkout = await RevolutCheckout(orderToken, mode)
        if (destroyed || !cardTargetRef.current) {
          checkout.destroy()
          return
        }

        const cardField = checkout.createCardField({
          target: cardTargetRef.current,
          name: name.trim(),
          billingAddress,
          theme: 'light',
          hidePostcodeField: true,
          onSuccess: () => {
            setCardSubmitting(false)
            onSuccessRef.current()
          },
          onError: (error) => {
            setCardSubmitting(false)
            onErrorRef.current(error.message || 'Card payment failed. Please try again.')
          },
          onCancel: () => {
            setCardSubmitting(false)
            onErrorRef.current('Payment was cancelled. You can try again or choose pay on arrival.')
          },
        })

        if (destroyed) {
          cardField.destroy()
          return
        }
        cardFieldRef.current = cardField
        setCardFieldReady(true)
      } catch (error) {
        if (destroyed) return
        initializationErrors.push(error instanceof Error ? error.message : 'Unable to load card payment.')
      }

      try {
        const paymentsModule = await RevolutCheckout.payments({
          publicToken,
          mode,
          locale: i18next.language?.startsWith('it') ? 'it' : 'auto',
        })
        if (destroyed || !revolutPayTargetRef.current || !applePayTargetRef.current || !googlePayTargetRef.current) {
          paymentsModule.destroy()
          return
        }
        paymentsModuleRef.current = paymentsModule

        try {
          paymentsModule.revolutPay.mount(revolutPayTargetRef.current, {
            currency: currency.toUpperCase(),
            totalAmount: Math.round(amount * 100),
            createOrder: async () => ({ publicId: orderToken }),
            customer: {
              name: name.trim() || undefined,
              email: email?.trim() || undefined,
              billingAddress,
            },
            buttonStyle: REVOLUT_BUTTON_STYLE,
          })
          paymentsModule.revolutPay.on('click', () => setCardSubmitting(true))
          paymentsModule.revolutPay.on('payment', (event) => {
            if (event.type === 'success') {
              setCardSubmitting(false)
              onSuccessRef.current(event.orderId)
            } else if (event.type === 'error') {
              setCardSubmitting(false)
              onErrorRef.current(event.error.message || 'Revolut Pay failed. Please try again.')
            } else {
              setCardSubmitting(false)
              onErrorRef.current('Payment was cancelled. You can try again or choose pay on arrival.')
            }
          })
          setRevolutPayReady(true)
        } catch {
          setRevolutPayReady(false)
        }

        const sharedPaymentRequestOptions = {
          currency: currency.toUpperCase(),
          amount: Math.round(amount * 100),
          createOrder: async () => ({ publicId: orderToken }),
          buttonStyle: REVOLUT_BUTTON_STYLE,
          onSuccess: () => {
            setCardSubmitting(false)
            onSuccessRef.current()
          },
          onError: (error: Error) => {
            setCardSubmitting(false)
            onErrorRef.current(error.message || 'Wallet payment failed. Please try again.')
          },
          onCancel: () => {
            setCardSubmitting(false)
            onErrorRef.current('Payment was cancelled. You can try again or choose pay on arrival.')
          },
        }
        const applePayInstance = paymentsModule.paymentRequest(applePayTargetRef.current, {
          ...sharedPaymentRequestOptions,
          preferredPaymentMethod: 'applePay',
        })
        paymentRequestInstancesRef.current = [applePayInstance]
        const googlePayInstance = paymentsModule.paymentRequest(googlePayTargetRef.current, {
          ...sharedPaymentRequestOptions,
          preferredPaymentMethod: 'googlePay',
        })
        const paymentRequestInstances = [applePayInstance, googlePayInstance]
        paymentRequestInstancesRef.current = paymentRequestInstances

        if (destroyed) {
          paymentRequestInstances.forEach((instance) => instance.destroy())
          paymentsModule.destroy()
          paymentRequestInstancesRef.current = []
          paymentsModuleRef.current = null
          return
        }

        const renderWalletIfAvailable = async (instance: typeof applePayInstance) => {
          try {
            const method = await instance.canMakePayment()
            if (destroyed || !method) return false
            await instance.render()
            return !destroyed
          } catch {
            return false
          }
        }
        const [applePayIsAvailable, googlePayIsAvailable] = await Promise.all([
          renderWalletIfAvailable(applePayInstance),
          renderWalletIfAvailable(googlePayInstance),
        ])
        if (destroyed) return

        if (!applePayIsAvailable) applePayInstance.destroy()
        if (!googlePayIsAvailable) googlePayInstance.destroy()
        paymentRequestInstancesRef.current = [
          ...(applePayIsAvailable ? [applePayInstance] : []),
          ...(googlePayIsAvailable ? [googlePayInstance] : []),
        ]
        setApplePayAvailable(applePayIsAvailable)
        setGooglePayAvailable(googlePayIsAvailable)
        setWalletAvailabilityChecked(true)
      } catch (error) {
        if (destroyed) return
        initializationErrors.push(error instanceof Error ? error.message : 'Unable to load Apple Pay or Google Pay.')
      }

      if (!destroyed) {
        setWalletAvailabilityChecked(true)
        setCheckoutLoading(false)
        if (initializationErrors.length > 0 && !cardFieldRef.current && !paymentsModuleRef.current) {
          onErrorRef.current(initializationErrors[0])
        }
      }
    }

    void initializePaymentMethods()

    return () => {
      destroyed = true
      cardFieldRef.current?.destroy()
      paymentRequestInstancesRef.current.forEach((instance) => instance.destroy())
      paymentsModuleRef.current?.destroy()
      cardFieldRef.current = null
      paymentRequestInstancesRef.current = []
      paymentsModuleRef.current = null
    }
  }, [amount, billingAddress, currency, environment, name, orderToken, publicToken])

  const submitCardPayment = () => {
    const normalizedEmail = checkoutEmail.trim()
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError(translateUi("Enter a valid email address for your payment receipt."))
      return
    }
    setEmailError(null)
    setCardSubmitting(true)
    cardFieldRef.current?.submit({
      name: name.trim(),
      email: normalizedEmail,
      billingAddress,
    })
  }

  return (
    <div className="revolut-checkout-surface space-y-4 text-gray-950">
      <div className="revolut-checkout-frame relative overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div
          className="space-y-5 bg-white p-4 sm:p-5"
          style={{ colorScheme: 'light' }}
        >
          <div className={walletAvailabilityChecked && !applePayAvailable && !googlePayAvailable ? 'hidden' : 'space-y-4'}>
            <div className={walletAvailabilityChecked && (applePayAvailable || googlePayAvailable) ? 'flex items-center gap-3 text-xs font-medium text-gray-400' : 'hidden'}>
              <span className="h-px flex-1 bg-gray-200" />
              <span>{translateUi("PAY WITH WALLET")}</span>
              <span className="h-px flex-1 bg-gray-200" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div ref={applePayTargetRef} className={!walletAvailabilityChecked || applePayAvailable ? 'min-h-12 w-full' : 'hidden'} />
              <div ref={googlePayTargetRef} className={!walletAvailabilityChecked || googlePayAvailable ? 'min-h-12 w-full' : 'hidden'} />
            </div>
          </div>
          <div className={!revolutPayReady && !checkoutLoading ? 'hidden' : 'space-y-4'}>
            <div className={revolutPayReady ? 'flex items-center gap-3 text-xs font-medium text-gray-400' : 'hidden'}>
              <span className="h-px flex-1 bg-gray-200" />
              <span>{applePayAvailable || googlePayAvailable ? translateUi("OR PAY WITH REVOLUT") : translateUi("PAY WITH REVOLUT")}</span>
              <span className="h-px flex-1 bg-gray-200" />
            </div>
            <div ref={revolutPayTargetRef} className="min-h-12 w-full" />
            {!revolutPayReady && !checkoutLoading && (
              <p className="text-center text-xs text-gray-500">{translateUi("Revolut Pay is unavailable for this payment.")}</p>
            )}
          </div>
          <div className={revolutPayReady || applePayAvailable || googlePayAvailable ? 'flex items-center gap-3 text-xs font-medium text-gray-400' : 'hidden'}>
            <span className="h-px flex-1 bg-gray-200" />
            <span>{translateUi("OR PAY BY CARD")}</span>
            <span className="h-px flex-1 bg-gray-200" />
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-gray-900">{translateUi("Card details")}</p>
            <div
              ref={cardTargetRef}
              className="min-h-[56px] w-full rounded-xl border border-gray-200 bg-white px-3 py-3"
              style={{ colorScheme: 'light' }}
            />
            {(!email?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) && (
              <div className="mt-4">
                <label htmlFor="revolut-payment-email" className="mb-1 block text-xs font-medium text-gray-700">
                  {translateUi("Email for payment receipt")}</label>
                <input
                  id="revolut-payment-email"
                  type="email"
                  autoComplete="email"
                  value={checkoutEmail}
                  onChange={(event) => {
                    setCheckoutEmail(event.target.value)
                    if (emailError) setEmailError(null)
                  }}
                  className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm text-gray-950 outline-none transition placeholder:text-gray-400 focus:border-amber-600 focus:ring-2 focus:ring-amber-100"
                  placeholder="you@example.com"
                />
                {emailError && <p className="mt-1 text-xs text-red-600">{emailError}</p>}
              </div>
            )}
            <button
              type="button"
              onClick={submitCardPayment}
              disabled={!cardFieldReady || checkoutLoading || cardSubmitting}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gray-950 px-4 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cardSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
              {translateUi("Pay by card")}</button>
            {!cardFieldReady && !checkoutLoading && (
              <p className="mt-2 text-xs text-red-600">{translateUi("Card payment is unavailable. Please try again.")}</p>
            )}
          </div>

        </div>
        {checkoutLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/95 px-6 text-center text-sm text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin text-amber-700" />
            <p className="font-semibold text-gray-900">{translateUi("Loading secure payment methods...")}</p>
          </div>
        )}
      </div>
      <p className="px-2 text-center text-[11px] leading-5 text-gray-500">
        {translateUi("Payments are handled securely by Revolut. We never store or process card details.")}</p>
    </div>
  )
}

interface DatePickerProps {
  value: string
  onChange: (date: string) => void
  openDates: (date: Date) => boolean
}

function SimpleDatePicker({ value, onChange, openDates }: DatePickerProps) {
  useUiLanguage()

  const { t } = useTranslation()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const gridStart = startOfWeek(today, { weekStartsOn: 0 })
  const days: Date[] = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  const weeks: Date[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  const DAY_LABELS = [
    t('publicBooking.datePicker.days.sun'),
    t('publicBooking.datePicker.days.mon'),
    t('publicBooking.datePicker.days.tue'),
    t('publicBooking.datePicker.days.wed'),
    t('publicBooking.datePicker.days.thu'),
    t('publicBooking.datePicker.days.fri'),
    t('publicBooking.datePicker.days.sat'),
  ]

  return (
    <div className="w-full">
      <div className="grid grid-cols-7 mb-1">
        {DAY_LABELS.map((d) => (
          <div key={d} className="text-center text-xs text-gray-400 font-medium py-1">{d}</div>
        ))}
      </div>
      {weeks.map((week, wi) => (
        <div key={wi} className="grid grid-cols-7">
          {week.map((date, di) => {
            const iso = format(date, 'yyyy-MM-dd')
            const isSelected = iso === value
            const isOpen = openDates(date)
            const isPast = date < today
            return (
              <button
                key={di}
                type="button"
                disabled={isPast || !isOpen}
                onClick={() => onChange(iso)}
                className={`
                  relative flex flex-col items-center justify-center h-9 rounded-lg text-sm font-medium transition-colors
                  ${isPast ? 'text-gray-300 cursor-not-allowed' : ''}
                  ${!isPast && !isOpen ? 'text-gray-300 cursor-not-allowed' : ''}
                  ${!isPast && isOpen && !isSelected ? 'text-gray-700 hover:bg-gray-100 cursor-pointer' : ''}
                  ${isSelected ? 'bg-gray-900 text-white cursor-pointer' : ''}
                `}
              >
                {format(date, 'd')}
                {!isPast && isOpen && !isSelected && (
                  <span className="absolute bottom-1 left-1/2 -translate-x-1/2 h-1 w-1 rounded-full bg-green-500" />
                )}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

function PublicLanguageSelect({ className = '' }: { className?: string }) {
  useUiLanguage()

  const { i18n } = useTranslation()

  return (
    <select
      value={PUBLIC_LANGUAGES.find((l) => i18n.language?.startsWith(l.code))?.code ?? 'en'}
      onChange={(e) => {
        void i18next.changeLanguage(e.target.value)
        applyRTL(e.target.value)
      }}
      className={`h-10 rounded-xl border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 shadow-sm hover:border-gray-400 focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10 ${className}`}
      aria-label={translateUi("Language")}
    >
      {PUBLIC_LANGUAGES.map((lng) => (
        <option key={lng.code} value={lng.code}>
          {lng.label}
        </option>
      ))}
    </select>
  )
}

export default function PublicBookingPage({ slug, orderDocumentId }: { slug: string; orderDocumentId?: string }) {
  useUiLanguage()

  const { t, i18n } = useTranslation()
  const ALL_STEP_LABELS = [
    t('publicBooking.stepLabels.partySize'),
    t('publicBooking.stepLabels.date'),
    t('publicBooking.stepLabels.time'),
    t('publicBooking.stepLabels.preorder'),
    t('publicBooking.stepLabels.contact'),
  ]
  const NO_PREORDER_LABELS = [
    t('publicBooking.stepLabels.partySize'),
    t('publicBooking.stepLabels.date'),
    t('publicBooking.stepLabels.time'),
    t('publicBooking.stepLabels.contact'),
  ]
  const COLLECTION_STEP_LABELS = [
    t('publicBooking.stepLabels.date'),
    t('publicBooking.stepLabels.time'),
    t('publicBooking.stepLabels.menu'),
    t('publicBooking.stepLabels.contact'),
  ]
  const ASAP_COLLECTION_STEP_LABELS = [
    t('publicBooking.stepLabels.menu'),
    t('publicBooking.stepLabels.contact'),
  ]
  const [step, setStep] = useState<Step>(1)
  const [confirmed, setConfirmed] = useState(false)
  const [confirmationId, setConfirmationId] = useState('')
  const [bookingDocumentId, setBookingDocumentId] = useState<string | null>(null)
  const [collectionOrderStatus, setCollectionOrderStatus] = useState<CollectionOrderStatus | null>(null)
  const [estimatedReadyMinutes, setEstimatedReadyMinutes] = useState<number | null>(null)
  const [estimatedReadyAt, setEstimatedReadyAt] = useState<string | null>(null)
  const [countdownNow, setCountdownNow] = useState(() => Date.now())
  const [mode, setMode] = useState<Mode>(null)
  const [persistedOrder, setPersistedOrder] = useState<PersistedPublicOrder | null>(() =>
    readPersistedOrder(slug),
  )
  const persistedOrderRef = useRef<PersistedPublicOrder | null>(persistedOrder)
  const paymentStatusRequestRef = useRef<Promise<PersistedPublicOrder | null> | null>(null)

  useEffect(() => {
    persistedOrderRef.current = persistedOrder
  }, [persistedOrder])

  // Track collection orders end-to-end while the customer keeps the page open.
  useEffect(() => {
    if (!bookingDocumentId || mode !== 'collection' || !confirmed) return
    if (collectionOrderStatus === 'left' || collectionOrderStatus === 'canceled') return

    let cancelled = false

    const applyStatus = (
      status: string | null | undefined,
      eta: number | null | undefined,
      etaAt: string | null | undefined,
    ) => {
      if (
        status !== 'request' &&
        status !== 'approved' &&
        status !== 'arrived' &&
        status !== 'in_delivery' &&
        status !== 'left' &&
        status !== 'canceled'
      ) {
        return
      }

      const nextStatus: CollectionOrderStatus = status
      setCollectionOrderStatus(nextStatus)
      if (nextStatus === 'approved') {
        setEstimatedReadyMinutes(eta ?? null)
        setEstimatedReadyAt(etaAt ?? null)
      } else {
        setEstimatedReadyMinutes(null)
        setEstimatedReadyAt(null)
      }
      setPersistedOrder((current) => {
        if (!current || current.documentId !== bookingDocumentId) return current
        const next = {
          ...current,
          status: nextStatus,
          estimatedReadyMinutes: nextStatus === 'approved' ? eta ?? null : null,
          estimatedReadyAt: nextStatus === 'approved' ? etaAt ?? null : null,
        }
        writePersistedOrder(slug, next)
        return next
      })
    }

    const checkStatus = async () => {
      try {
        const res = await fetch(`${STRAPI_URL}/api/public/orders/${bookingDocumentId}/status`)
        if (!res.ok || cancelled) return
        const body = await res.json().catch(() => null)
        if (cancelled) return
        applyStatus(
          body?.data?.status,
          body?.data?.estimatedReadyMinutes,
          body?.data?.estimatedReadyAt,
        )
      } catch {
        // The server-sent event stream remains primary; polling is a fallback.
      }
    }

    const events = new EventSource(`/api/orders/${bookingDocumentId}/events`)
    events.onmessage = (event) => {
      try {
        const body = JSON.parse(event.data)
        applyStatus(body?.data?.status, body?.data?.estimatedReadyMinutes, body?.data?.estimatedReadyAt)
      } catch { /* Ignore malformed keepalives. */ }
    }

    void checkStatus()
    const intervalId = window.setInterval(() => {
      void checkStatus()
    }, 3000)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      events.close()
    }
  }, [bookingDocumentId, collectionOrderStatus, confirmed, mode])

  useEffect(() => {
    if (mode !== 'collection' || !confirmed) return
    if (collectionOrderStatus !== 'approved' || !estimatedReadyAt) return

    setCountdownNow(Date.now())
    const intervalId = window.setInterval(() => {
      setCountdownNow(Date.now())
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [collectionOrderStatus, confirmed, estimatedReadyAt, mode])
  const [termsExpanded, setTermsExpanded] = useState(false)

  const [collectionStep, setCollectionStep] = useState<CollectionStep>(1)
  const [collectionFulfillment, setCollectionFulfillment] = useState<FulfillmentMethod>('pickup')
  const [collectionAsap, setCollectionAsap] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pay_on_arrival')
  const [collectionMenuError, setCollectionMenuError] = useState<string | null>(null)
  const [menuLoading, setMenuLoading] = useState(false)
  const [locationLoading, setLocationLoading] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [deliveryCoords, setDeliveryCoords] = useState<{ latitude: number; longitude: number } | null>(null)
  const [deliveryBillingAddress, setDeliveryBillingAddress] = useState<RevolutBillingAddress | undefined>()
  const [deliveryMapOpen, setDeliveryMapOpen] = useState(false)
  const [deliveryMapResolving, setDeliveryMapResolving] = useState(false)
  const [deliveryMapDraft, setDeliveryMapDraft] = useState<LocationSelection | null>(null)
  const [pendingFulfillmentSwitch, setPendingFulfillmentSwitch] = useState<FulfillmentMethod | null>(null)
  const [deliveryQuote, setDeliveryQuote] = useState<{
    distanceKm: number
    deliveryFee: number
    deliveryChargePerKm: number
    deliveryFlatFee: number
    method: string
  } | null>(null)
  const [deliveryQuoteLoading, setDeliveryQuoteLoading] = useState(false)

  // Shared booking state
  const [people, setPeople] = useState(2)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [tableDocumentIds, setTableDocumentIds] = useState('')
  const [seatCheckLoading, setSeatCheckLoading] = useState(false)
  const [seatCheckError, setSeatCheckError] = useState<string | null>(null)
  const [preOrderItems, setPreOrderItems] = useState<
    PublicOrderCartItem[]
  >([])
  const [menuItems, setMenuItems] = useState<any[]>([])
  const [menuCategories, setMenuCategories] = useState<any[]>([])
  const [menuCategoryId, setMenuCategoryId] = useState<string | null>(null)
  const [loadedMenuCategoryIds, setLoadedMenuCategoryIds] = useState<string[]>([])
  const [choiceItem, setChoiceItem] = useState<any | null>(null)
  const [weightItem, setWeightItem] = useState<any | null>(null)
  const [weightInput, setWeightInput] = useState('500')
  const [weightUnit, setWeightUnit] = useState<'g' | 'kg'>('g')
  const [choiceSelections, setChoiceSelections] = useState<ChoiceSelectionMap>({})
  const [choiceQuantity, setChoiceQuantity] = useState(1)
  const [choicePieceSelections, setChoicePieceSelections] = useState<ChoiceSelectionMap[]>([{}])
  const [expandedChoicePiece, setExpandedChoicePiece] = useState(0)
  const [editingCartLineKey, setEditingCartLineKey] = useState<string | null>(null)
  const [orderSummaryOpen, setOrderSummaryOpen] = useState(false)
  const [expandedCartExtras, setExpandedCartExtras] = useState<Record<string, boolean>>({})
  const [paymentCheckoutOpen, setPaymentCheckoutOpen] = useState(false)
  const [paymentCheckoutError, setPaymentCheckoutError] = useState<string | null>(null)
  const [paymentCheckoutLoading, setPaymentCheckoutLoading] = useState(false)
  const [couponCode, setCouponCode] = useState('')
  const [couponPreview, setCouponPreview] = useState<PublicCouponPreview | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [couponLoading, setCouponLoading] = useState(false)
  const [draftRestored, setDraftRestored] = useState(false)
  const [isDesktopViewport, setIsDesktopViewport] = useState(false)
  const restoredCouponCodeRef = useRef<string | null>(null)

  useEffect(() => {
    if (!paymentCheckoutOpen) return
    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!themeColorMeta) return

    const previousThemeColor = themeColorMeta.content
    themeColorMeta.content = '#fffdf9'
    return () => {
      themeColorMeta.content = previousThemeColor
    }
  }, [paymentCheckoutOpen])

  useEffect(() => {
    if (!paymentCheckoutOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [paymentCheckoutOpen])

  // Data fetching
  const { data: restaurantResp, isLoading: loadingRestaurant } = usePublicRestaurant(slug)
  const restaurants = (restaurantResp as any)?.data
  const restaurant = Array.isArray(restaurants) ? restaurants[0] : null
  const config = restaurant?.bookingPageConfig ?? null
  const { data: orderSettingsResp } = usePublicOrderSettings(slug)
  const orderSettings = (orderSettingsResp as any)?.data ?? null
  const deliveryChargePerKm = Number(orderSettings?.deliveryChargePerKm ?? restaurant?.deliveryChargePerKm ?? 0) || 0
  const deliveryFlatFee = Number(orderSettings?.deliveryFlatFee ?? restaurant?.deliveryFlatFee ?? 0) || 0
  const hasDeliveryZones = (orderSettings?.deliveryZones?.length ?? 0) > 0
  const deliveryRequiresGps = deliveryFlatFee <= 0 && deliveryChargePerKm > 0
  const onlinePaymentsAvailable =
    orderSettings?.onlinePaymentsEnabled === true &&
    orderSettings?.onlinePaymentsConfigured === true &&
    (orderSettings?.onlinePaymentProvider === 'revolut' || orderSettings?.onlinePaymentProvider === 'stripe')
  const onlinePaymentProviderName = orderSettings?.onlinePaymentProvider === 'stripe' ? 'Stripe' : 'Revolut'
  const hasWeightedItems = preOrderItems.some((item) => item.weightGrams != null)
  const payOnArrivalAvailable = hasWeightedItems || !onlinePaymentsAvailable || orderSettings?.onlinePaymentsOptional !== false

  useEffect(() => {
    if (typeof window === 'undefined') return
    const query = window.matchMedia('(min-width: 1024px)')
    const update = () => setIsDesktopViewport(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const { data: ohResp, isLoading: loadingOH } = usePublicOpeningHours(
    restaurant?.documentId ?? null,
  )
  const openingHours = (ohResp as any)?.data ?? []
  const bookingOpeningHours = useMemo(
    () => openingHours.filter((hour: any) => openingHourMatchesSchedule(hour, 'booking')),
    [openingHours],
  )
  const collectionSchedule: OpeningHourSchedule =
    collectionFulfillment === 'delivery' ? 'delivery' : 'order'
  const collectionOpeningHours = useMemo(
    () => openingHours.filter((hour: any) => openingHourMatchesSchedule(hour, collectionSchedule)),
    [collectionSchedule, openingHours],
  )

  const createPublicRequest = useCreatePublicRequest()

  const questions: CustomQuestion[] = config?.customQuestions ?? []
  const showEmail = config?.showEmail ?? true
  const requireEmail = config?.requireEmail ?? false
  const hasTerms = !!(config?.termsAndConditions?.trim())
  // requireTerms toggles whether the checkbox blocks submission. The terms text
  // is still rendered when present; this flag only controls the validation gate.
  const termsRequired = hasTerms && (config?.requireTerms ?? true)
  const allowReservations = config?.allowReservations ?? true
  const allowPreOrder = config?.allowPreOrder ?? false
  const allowCollectionOrders = config?.allowCollectionOrders ?? false
  const allowScheduledCollectionOrders = config?.allowScheduledCollectionOrders ?? true
  const acceptAsapOrders = orderSettings?.acceptAsapOrders ?? restaurant?.acceptAsapOrders ?? false
  const asapOnlyMode = !allowScheduledCollectionOrders

  // Mode resolution:
  //   - both off                        → page is unavailable
  //   - reservations off, collection on → land directly in collection mode
  //   - collection off, reservations on → land directly in reservation mode
  //   - both on                         → show mode selection
  const effectiveMode: Mode = !allowReservations && allowCollectionOrders
    ? 'collection'
    : !allowCollectionOrders && allowReservations && mode === null
      ? 'reservation'
      : mode

  useEffect(() => {
    if (hasWeightedItems && paymentMethod !== 'pay_on_arrival') {
      setPaymentMethod('pay_on_arrival')
    } else if (!onlinePaymentsAvailable && paymentMethod !== 'pay_on_arrival') {
      setPaymentMethod('pay_on_arrival')
    } else if (onlinePaymentsAvailable && !payOnArrivalAvailable && paymentMethod !== 'card') {
      setPaymentMethod('card')
    }
  }, [hasWeightedItems, onlinePaymentsAvailable, payOnArrivalAvailable, paymentMethod])

  const schema = buildContactSchema(showEmail, requireEmail, questions, termsRequired, t)
  const form = useForm<ContactForm>({
    resolver: zodResolver(schema) as any,
    defaultValues: {
      name: '',
      phone: '',
      email: '',
      message: '',
      deliveryAddress: '',
      deliveryLocation: '',
      acceptedTerms: false as any,
    },
  })
  const watchedFormValues = form.watch()
  const revolutBillingAddress = useMemo(
    () => {
      const isDelivery = effectiveMode === 'collection' && collectionFulfillment === 'delivery'
      if (isDelivery) {
        return deliveryBillingAddress ??
          buildRevolutBillingAddress(watchedFormValues.deliveryAddress, undefined, undefined, 'delivery')
      }
      return buildRevolutBillingAddress(undefined, restaurant?.address, undefined, 'pickup')
    },
    [collectionFulfillment, deliveryBillingAddress, effectiveMode, restaurant?.address, watchedFormValues.deliveryAddress],
  )
  const formHasDraftValue = Object.values(watchedFormValues ?? {}).some((value) => {
    if (typeof value === 'string') return value.trim().length > 0
    return value === true
  })
  const hasInProgressDraft =
    !confirmed &&
    !orderDocumentId &&
    (
      mode !== null ||
      step > 1 ||
      collectionStep > 1 ||
      !!date ||
      !!time ||
      collectionAsap ||
      tableDocumentIds.length > 0 ||
      preOrderItems.length > 0 ||
      formHasDraftValue
    )

  const coverImageUrl = config?.coverImage
    ? config.coverImage.url.startsWith('http')
      ? config.coverImage.url
      : `${STRAPI_URL}${config.coverImage.url}`
    : null

  const logoUrl = config?.logo
    ? config.logo.url.startsWith('http')
      ? config.logo.url
      : `${STRAPI_URL}${config.logo.url}`
    : null

  const reservationTimeSlots = date ? getSlotsForDate(bookingOpeningHours, date) : []
  const collectionTimeSlots = date ? getSlotsForDate(collectionOpeningHours, date) : []
  const reservationIsOpen = (d: Date) => isDateOpen(d, bookingOpeningHours)
  const collectionIsOpen = (d: Date) => isDateOpen(d, collectionOpeningHours)
  const currency = (restaurant?.currency?.trim() || 'EUR').toUpperCase()
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const collectionPreviewDate = date || todayStr
  const orderOpenOnPreviewDate = getSlotsForDate(
    openingHours.filter((hour: any) => openingHourMatchesSchedule(hour, 'order')),
    collectionPreviewDate,
  ).length > 0
  const deliveryOpenOnPreviewDate = getSlotsForDate(
    openingHours.filter((hour: any) => openingHourMatchesSchedule(hour, 'delivery')),
    collectionPreviewDate,
  ).length > 0

  useEffect(() => {
    if (effectiveMode !== 'collection') return

    if (collectionFulfillment === 'delivery' && !deliveryOpenOnPreviewDate && orderOpenOnPreviewDate) {
      switchCollectionFulfillment('pickup')
      return
    }

    if (collectionFulfillment === 'pickup' && !orderOpenOnPreviewDate && deliveryOpenOnPreviewDate) {
      switchCollectionFulfillment('delivery')
    }
  }, [
    asapOnlyMode,
    collectionFulfillment,
    collectionPreviewDate,
    deliveryOpenOnPreviewDate,
    effectiveMode,
    orderOpenOnPreviewDate,
  ])

  const formatMoney = (amount: number) => {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
      }).format(amount)
    } catch {
      return `${currency} ${amount.toFixed(2)}`
    }
  }

  const getCartItemKey = (item: Pick<PublicOrderCartItem, 'menuItemDocumentId' | 'selectedOptions'>) => {
    const optionsKey = (item.selectedOptions ?? [])
      .map((option) => `${option.group ?? ''}:${option.name}:${option.priceDelta ?? 0}`)
      .join('|')
    return optionsKey ? `${item.menuItemDocumentId}::${optionsKey}` : item.menuItemDocumentId
  }

  const itemWeightGrams = () => {
    const value = Number(weightInput)
    return Number.isFinite(value) ? Math.round(value * (weightUnit === 'kg' ? 1000 : 1)) : 0
  }

  const formatCartQuantity = (item: PublicOrderCartItem) => {
    if (item.weightGrams != null) {
      return item.weightGrams % 1000 === 0 ? `${item.weightGrams / 1000} kg` : `${item.weightGrams} g`
    }
    return `${item.quantity}×`
  }

  const getCartLineTotal = (item: PublicOrderCartItem) => item.weightGrams != null
    ? getDisplayBasePrice(item) * item.weightGrams / 1000 + (item.optionTotal ?? selectedOptionTotal(item.selectedOptions))
    : item.price * item.quantity

  const selectedOptionTotal = (selectedOptions: SelectedMenuOption[] | undefined) =>
    (selectedOptions ?? []).reduce((sum, option) => {
      const quantity = Math.max(1, Number(option.quantity) || 1)
      const priceDelta = Number(option.priceDelta ?? 0)
      return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0)
    }, 0)

  const getDisplayBasePrice = (item: PublicOrderCartItem) => {
    if (item.basePrice != null && Number.isFinite(Number(item.basePrice))) return Number(item.basePrice)
    return Math.max(0, Number(item.price ?? 0) - selectedOptionTotal(item.selectedOptions))
  }

  const formatSelectedOptionLabel = (option: SelectedMenuOption) => {
    const quantity = Math.max(1, Number(option.quantity) || 1)
    const priceDelta = Number(option.priceDelta ?? 0)
    const priceLabel = Number.isFinite(priceDelta) && priceDelta !== 0
      ? ` ${priceDelta > 0 ? '+' : ''}${formatMoney(priceDelta * quantity)}`
      : ''
    return `${option.group ? `${option.group}: ` : ''}${quantity > 1 ? `${quantity}x ` : ''}${option.name}${priceLabel}`
  }

  const splitOptionName = (name: string) => {
    const [maybeGroup, ...rest] = name.split(':')
    const optionName = rest.join(':').trim()
    if (!optionName) return { group: null, name: name.trim() }
    return { group: maybeGroup.trim(), name: optionName }
  }

  const getChoiceGroups = (item: any) => {
    const rawOptions = [
      ...(Array.isArray(item?.modifiers) ? item.modifiers : []),
      ...(Array.isArray(item?.options) ? item.options : []),
    ]
      .map((option: any) => {
        const rawName = typeof option?.name === 'string' ? option.name.trim() : ''
        if (!rawName) return null
        const parsed = splitOptionName(rawName)
        return {
          id: parsed.group ?? 'Options',
          label: parsed.group ?? 'Options',
          required: parsed.group != null,
          option: {
            name: parsed.name,
            group: parsed.group ?? undefined,
            priceDelta: Number(option.priceDelta ?? 0) || 0,
          } satisfies SelectedMenuOption,
        }
      })
      .filter(Boolean) as Array<{
        id: string
        label: string
        required: boolean
        option: SelectedMenuOption
      }>

    if (rawOptions.length === 0) return []

    const grouped = new Map<string, { id: string; label: string; required: boolean; options: SelectedMenuOption[] }>()
    for (const entry of rawOptions) {
      const existing = grouped.get(entry.id)
      if (existing) {
        existing.required = existing.required || entry.required
        existing.options.push(entry.option)
      } else {
        grouped.set(entry.id, {
          id: entry.id,
          label: entry.label,
          required: entry.required,
          options: [entry.option],
        })
      }
    }

    return Array.from(grouped.values())
  }

  const getItemDescription = (item: any) => {
    if (typeof item?.description === 'string' && item.description.trim()) return item.description.trim()
    if (typeof item?.shortDescription === 'string' && item.shortDescription.trim()) return item.shortDescription.trim()
    return ''
  }

  const getItemIngredients = (item: any) => {
    const raw = item?.ingredients ?? item?.ingredientList ?? item?.ingredient
    if (Array.isArray(raw)) {
      return raw
        .map((entry) => {
          if (typeof entry === 'string') return entry.trim()
          if (typeof entry?.name === 'string') return entry.name.trim()
          return ''
        })
        .filter(Boolean)
    }
    if (typeof raw === 'string') {
      return raw
        .split(/[,;\n]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    }
    return []
  }

  const getItemBasePrice = (item: any) => Number(item?.basePrice ?? item?.price ?? 0) || 0

  const getSelectedOptionsFromChoiceState = (selections: ChoiceSelectionMap = choiceSelections) => {
    if (!choiceItem) return []
    return getChoiceGroups(choiceItem).flatMap((group) => {
      const selected = selections[group.id]
      const selectedNames = Array.isArray(selected) ? selected : selected ? [selected] : []
      return selectedNames
        .map((name) => group.options.find((option) => option.name === name))
        .filter(Boolean) as SelectedMenuOption[]
    })
  }

  const choiceGroups = choiceItem ? getChoiceGroups(choiceItem) : []
  const visibleChoicePieces = choicePieceSelections.slice(0, choiceQuantity)
  const isChoicePieceValid = (selections: ChoiceSelectionMap) =>
    choiceGroups.every((group) => {
      if (!group.required) return true
      const selected = selections[group.id]
      return typeof selected === 'string' && selected.trim().length > 0
    })
  const choicePickerValid = visibleChoicePieces.every(isChoicePieceValid)
  const choiceTotalPrice = choiceItem
    ? visibleChoicePieces.reduce(
        (sum, selections) =>
          sum + getItemBasePrice(choiceItem) + selectedOptionTotal(getSelectedOptionsFromChoiceState(selections)),
        0,
      )
    : 0

  const requestDeliveryQuote = async (coords: { latitude: number; longitude: number }) => {
    if (deliveryFlatFee > 0 && !hasDeliveryZones) {
      setDeliveryQuote({
        distanceKm: 0,
        deliveryFee: deliveryFlatFee,
        deliveryChargePerKm: 0,
        deliveryFlatFee,
        method: 'flat',
      })
      return
    }

    if (deliveryChargePerKm <= 0 && !hasDeliveryZones) {
      setDeliveryQuote(null)
      return
    }

    setDeliveryQuoteLoading(true)
    setLocationError(null)
    try {
      const quote = await fetchPublicDeliveryQuote(
        slug,
        coords.latitude,
        coords.longitude,
        form.getValues('deliveryAddress'),
      )
      setDeliveryQuote({
        distanceKm: Number(quote.data.distanceKm ?? 0),
        deliveryFee: Number(quote.data.deliveryFee ?? 0),
        deliveryChargePerKm: Number(quote.data.deliveryChargePerKm ?? 0),
        deliveryFlatFee: Number(quote.data.deliveryFlatFee ?? 0),
        method: quote.data.method,
      })
    } catch (err) {
      setDeliveryQuote(null)
      setLocationError(err instanceof Error ? err.message : t('publicBooking.errors.deliveryQuoteFailed'))
    } finally {
      setDeliveryQuoteLoading(false)
    }
  }

  useEffect(() => {
    setPersistedOrder(readPersistedOrder(slug))
  }, [slug])

  useEffect(() => {
    setDraftRestored(false)
    if (orderDocumentId) {
      writePublicOrderDraft(slug, null)
      setDraftRestored(true)
      return
    }

    const draft = readPublicOrderDraft(slug)
    if (!draft) {
      setDraftRestored(true)
      return
    }

    setMode(draft.mode)
    setStep(draft.step)
    setCollectionStep(draft.collectionStep)
    setCollectionFulfillment(draft.collectionFulfillment)
    setCollectionAsap(draft.collectionAsap)
    setPeople(draft.people)
    setDate(draft.date)
    setTime(draft.time)
    setTableDocumentIds(draft.tableDocumentIds)
    setPaymentMethod(draft.paymentMethod ?? 'pay_on_arrival')
    const restoredCouponCode = draft.couponCode?.trim() ?? ''
    setCouponCode(restoredCouponCode)
    setCouponPreview(null)
    setCouponError(null)
    restoredCouponCodeRef.current = restoredCouponCode || null
    setPreOrderItems(
      (draft.preOrderItems ?? []).map((item, index) => ({
        ...item,
        selectedOptions: item.selectedOptions ?? [],
        cartItemKey: item.cartItemKey ?? `${getCartItemKey(item)}${item.weightGrams != null ? `::weight-${item.weightGrams}-${index}` : ''}`,
      })),
    )
    setDeliveryCoords(draft.deliveryCoords ?? null)
    if (draft.deliveryCoords) void requestDeliveryQuote(draft.deliveryCoords)
    form.reset({
      name: '',
      phone: '',
      email: '',
      message: '',
      deliveryAddress: draft.deliveryAddress ?? '',
      deliveryLocation: draft.deliveryLocation ?? '',
      acceptedTerms: false as any,
      ...draft.formValues,
    })
    setDraftRestored(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, orderDocumentId])

  useEffect(() => {
    if (!draftRestored) return

    if (confirmed || !hasInProgressDraft) {
      writePublicOrderDraft(slug, null)
      return
    }

    writePublicOrderDraft(slug, {
      version: 1,
      mode: effectiveMode,
      step,
      collectionStep,
      collectionFulfillment,
      collectionAsap,
      people,
      date,
      time,
      tableDocumentIds,
      preOrderItems,
      deliveryAddress: watchedFormValues.deliveryAddress,
      deliveryLocation: watchedFormValues.deliveryLocation,
      deliveryCoords,
      paymentMethod,
      couponCode: (couponPreview?.code ?? couponCode.trim()) || undefined,
      formValues: form.getValues(),
      updatedAt: new Date().toISOString(),
    })
  }, [
    collectionAsap,
    collectionFulfillment,
    collectionStep,
    confirmed,
    date,
    deliveryCoords,
    draftRestored,
    effectiveMode,
    hasInProgressDraft,
    people,
    paymentMethod,
    couponCode,
    couponPreview?.code,
    preOrderItems,
    slug,
    step,
    tableDocumentIds,
    time,
    watchedFormValues,
  ])

  useEffect(() => {
    if (!hasInProgressDraft || paymentCheckoutOpen) return

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasInProgressDraft, paymentCheckoutOpen])

  // Default language to restaurant's preferred languageCode (only on initial load).
  useEffect(() => {
    const restaurantLang = restaurant?.languageCode
    if (!restaurantLang) return
    if (!PUBLIC_LANGUAGES.some((l) => l.code === restaurantLang)) return
    if (i18n.language?.startsWith(restaurantLang)) return
    void i18n.changeLanguage(restaurantLang)
    applyRTL(restaurantLang)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurant?.documentId])

  const restorePersistedOrder = (order: PersistedPublicOrder) => {
    const paymentNeedsConfirmation = order.paymentMethod === 'card' && order.paymentStatus !== 'paid'
    setMode('collection')
    setConfirmed(!paymentNeedsConfirmation)
    setConfirmationId(order.bookosId || order.documentId)
    setBookingDocumentId(order.documentId)
    setCollectionOrderStatus(order.status)
    setEstimatedReadyMinutes(order.estimatedReadyMinutes)
    setEstimatedReadyAt(order.estimatedReadyAt)
    setCollectionFulfillment(order.fulfillmentMethod)
    setCollectionAsap(order.asap)
    setPaymentMethod(order.paymentMethod ?? 'pay_on_arrival')
    setPaymentCheckoutOpen(paymentNeedsConfirmation)
    setPaymentCheckoutError(
      order.paymentStatus === 'pending'
        ? translateUi("Payment is still being confirmed. This order will only be sent to the restaurant after payment succeeds.")
        : null,
    )
    setDate(order.date)
    setTime(order.time)
    setPreOrderItems(
      order.items.map((item, index) => ({
        ...item,
        selectedOptions: item.selectedOptions ?? [],
        cartItemKey: item.cartItemKey ?? `${getCartItemKey(item)}${item.weightGrams != null ? `::weight-${item.weightGrams}-${index}` : ''}`,
      })),
    )
    setCountdownNow(Date.now())
  }

  const getShareableOrderUrl = (order: PersistedPublicOrder | null) => {
    if (!order?.statusUrl || typeof window === 'undefined') return null
    try {
      return new URL(order.statusUrl, window.location.origin).toString()
    } catch {
      return order.statusUrl
    }
  }

  const refreshPersistedPaymentStatus = useCallback(async () => {
    const baseOrder = persistedOrderRef.current
    if (!baseOrder?.documentId) return null
    if (paymentStatusRequestRef.current) return paymentStatusRequestRef.current

    const request = (async () => {
      const paymentRes = await fetch(`${STRAPI_URL}/api/public/orders/${baseOrder.documentId}/payment-status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      })
      const paymentBody = await paymentRes.json().catch(() => null)
      if (!paymentRes.ok || !paymentBody?.data?.documentId) return null

      const nextOrder = applyPaymentPayloadToPersistedOrder(baseOrder, paymentBody.data)
      if (paymentTrackingSnapshot(nextOrder) !== paymentTrackingSnapshot(baseOrder)) {
        setPersistedOrder((current) => {
          const source = current?.documentId === baseOrder.documentId ? current : baseOrder
          const next = applyPaymentPayloadToPersistedOrder(source, paymentBody.data)
          if (paymentTrackingSnapshot(next) === paymentTrackingSnapshot(source)) return current
          persistedOrderRef.current = next
          writePersistedOrder(slug, next)
          return next
        })
      }
      return nextOrder
    })()

    paymentStatusRequestRef.current = request
    try {
      return await request
    } finally {
      if (paymentStatusRequestRef.current === request) {
        paymentStatusRequestRef.current = null
      }
    }
  }, [slug])

  const refreshPersistedPaymentStatusUntilSettled = useCallback(async () => {
    let latestOrder: PersistedPublicOrder | null = null
    for (let attempt = 0; attempt < 10; attempt += 1) {
      latestOrder = await refreshPersistedPaymentStatus().catch(() => null)
      if (
        latestOrder?.paymentStatus === 'paid' ||
        latestOrder?.paymentStatus === 'failed' ||
        latestOrder?.paymentStatus === 'refunded'
      ) {
        return latestOrder
      }
      await new Promise((resolve) => window.setTimeout(resolve, attempt < 3 ? 1500 : 3000))
    }
    return latestOrder
  }, [refreshPersistedPaymentStatus])

  useEffect(() => {
    if (persistedOrder?.paymentMethod !== 'card' || persistedOrder.paymentStatus !== 'pending') return
    if (paymentCheckoutOpen) return

    let cancelled = false
    let timeout: number | null = null
    const pollPaymentStatus = async () => {
      if (typeof document !== 'undefined' && document.hidden) return
      const updatedOrder = await refreshPersistedPaymentStatus().catch(() => null)
      if (cancelled || !updatedOrder) return
      if (updatedOrder.paymentStatus === 'paid') {
        restorePersistedOrder(updatedOrder)
      }
    }
    timeout = window.setTimeout(pollPaymentStatus, 30000)
    const interval = window.setInterval(pollPaymentStatus, 60000)
    return () => {
      cancelled = true
      if (timeout != null) window.clearTimeout(timeout)
      window.clearInterval(interval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistedOrder?.documentId, persistedOrder?.paymentMethod, persistedOrder?.paymentStatus, paymentCheckoutOpen, refreshPersistedPaymentStatus])

  useEffect(() => {
    if (!paymentCheckoutOpen) return
    if (persistedOrder?.paymentMethod !== 'card' || persistedOrder.paymentStatus !== 'pending') return

    let cancelled = false
    let checking = false
    let timeout: number | null = null

    const checkPaymentStatus = async () => {
      if (cancelled || checking) return
      checking = true
      const updatedOrder = await refreshPersistedPaymentStatus().catch(() => null)
      checking = false
      if (cancelled || !updatedOrder) return

      if (updatedOrder.paymentStatus === 'paid') {
        setPaymentCheckoutOpen(false)
        setPaymentCheckoutError(null)
        restorePersistedOrder(updatedOrder)
        return
      }
      if (updatedOrder.paymentStatus === 'failed' || updatedOrder.paymentStatus === 'refunded') {
        setPaymentCheckoutError(translateUi("Payment could not be confirmed. Please try again or choose pay on arrival."))
      }
    }

    const handleVisible = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        void checkPaymentStatus()
      }
    }

    timeout = window.setTimeout(checkPaymentStatus, 2500)
    const interval = window.setInterval(handleVisible, 5000)
    window.addEventListener('focus', handleVisible)
    document.addEventListener('visibilitychange', handleVisible)

    return () => {
      cancelled = true
      if (timeout != null) window.clearTimeout(timeout)
      window.clearInterval(interval)
      window.removeEventListener('focus', handleVisible)
      document.removeEventListener('visibilitychange', handleVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentCheckoutOpen, persistedOrder?.documentId, persistedOrder?.paymentMethod, persistedOrder?.paymentStatus, refreshPersistedPaymentStatus])

  useEffect(() => {
    if (!orderDocumentId) return

    let cancelled = false

    const loadSharedOrder = async () => {
      try {
        const res = await fetch(`${STRAPI_URL}/api/public/orders/${orderDocumentId}/status`)
        if (!res.ok) return
        const body = await res.json().catch(() => null)
        if (cancelled || !body?.data?.documentId) return
        let payload = body.data
        const returnedFromPayment =
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('payment') === 'return'
        if (payload.paymentMethod === 'card' && (payload.paymentStatus === 'pending' || returnedFromPayment)) {
          const paymentRes = await fetch(`${STRAPI_URL}/api/public/orders/${orderDocumentId}/payment-status`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
          })
          const paymentBody = await paymentRes.json().catch(() => null)
          if (!cancelled && paymentRes.ok && paymentBody?.data?.documentId) {
            payload = paymentBody.data
          }
        }

        const status =
          payload.status === 'request' ||
          payload.status === 'approved' ||
          payload.status === 'arrived' ||
          payload.status === 'in_delivery' ||
          payload.status === 'left' ||
          payload.status === 'canceled'
            ? payload.status
            : 'request'
        const items: PublicOrderCartItem[] = Array.isArray(payload.items)
          ? payload.items.map((item: any) => ({
              menuItemDocumentId: item.menuItemDocumentId ?? item.documentId ?? '',
              quantity: Number(item.quantity ?? 1),
              weightGrams: item.weightGrams == null ? undefined : Number(item.weightGrams),
              name: item.name ?? 'Item',
              price: Number(item.unitTotal ?? item.price ?? 0),
              basePrice: item.basePrice == null && item.price == null ? undefined : Number(item.basePrice ?? item.price),
              optionTotal: item.optionTotal == null ? undefined : Number(item.optionTotal),
              selectedOptions: Array.isArray(item.selectedOptions) ? item.selectedOptions : [],
            }))
          : []
        items.forEach((item, index) => {
          item.cartItemKey = `${getCartItemKey(item)}${item.weightGrams != null ? `::weight-${item.weightGrams}-${index}` : ''}`
        })
        const restoredOrder: PersistedPublicOrder = {
          documentId: payload.documentId,
          bookosId: payload.bookosId ?? payload.documentId,
          statusUrl: payload.statusUrl ?? `/restaurants/${slug}/orders/${payload.documentId}`,
          date: payload.date,
          time: payload.time,
          fulfillmentMethod: payload.fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
          asap: payload.asap === true,
          status,
          estimatedReadyMinutes: payload.estimatedReadyMinutes ?? null,
          estimatedReadyAt: payload.estimatedReadyAt ?? null,
          subtotal: Number(payload.subtotal ?? items.reduce((sum, item) => sum + getCartLineTotal(item), 0)),
          deliveryDistanceKm: Number(payload.deliveryDistanceKm ?? 0),
          deliveryFee: Number(payload.deliveryFee ?? 0),
          deliveryChargePerKm: Number(payload.deliveryChargePerKm ?? 0),
          deliveryFlatFee: Number(payload.deliveryFlatFee ?? 0),
          paymentMethod: payload.paymentMethod === 'card' ? 'card' : 'pay_on_arrival',
          paymentStatus:
            payload.paymentStatus === 'paid' ||
            payload.paymentStatus === 'pending' ||
            payload.paymentStatus === 'failed' ||
            payload.paymentStatus === 'refunded'
              ? payload.paymentStatus
              : 'unpaid',
          paymentProvider: payload.paymentProvider ?? null,
          paymentCheckoutUrl: payload.paymentCheckoutUrl ?? null,
          paymentCheckoutToken: payload.paymentCheckoutToken ?? null,
          paymentPublicToken: orderSettings?.revolutPublicToken ?? null,
          paymentAmount: payload.paymentAmount == null ? undefined : Number(payload.paymentAmount),
          paymentCurrency: payload.paymentCurrency ?? null,
          paidAt: payload.paidAt ?? null,
          discountAmount: payload.discountAmount == null ? undefined : Number(payload.discountAmount),
          discountCode: payload.discountCode ?? null,
          coupon: payload.coupon ?? null,
          total: Number(payload.total ?? items.reduce((sum, item) => sum + getCartLineTotal(item), 0)),
          itemCount: Number(payload.itemCount ?? items.reduce((sum, item) => sum + item.quantity, 0)),
          items,
          createdAt: new Date().toISOString(),
        }

        setPersistedOrder(restoredOrder)
        writePersistedOrder(slug, restoredOrder)
        restorePersistedOrder(restoredOrder)
      } catch {
        // The normal public booking flow remains available if the shared link is invalid.
      }
    }

    void loadSharedOrder()

    return () => {
      cancelled = true
    }
  }, [orderDocumentId, slug])

  const getAsapSelection = () => {
    const now = new Date()
    return {
      date: format(now, 'yyyy-MM-dd'),
      time: format(now, 'HH:mm'),
    }
  }

  const applyAsapSelection = () => {
    const asapSelection = getAsapSelection()
    setCollectionAsap(true)
    setDate(asapSelection.date)
    setTime(asapSelection.time)
  }

  const switchCollectionFulfillment = (nextFulfillment: FulfillmentMethod) => {
    if (collectionFulfillment === nextFulfillment) return

    setCollectionFulfillment(nextFulfillment)
    setDeliveryBillingAddress(undefined)
    setLocationError(null)
    form.clearErrors(['deliveryAddress', 'root'])
    if (nextFulfillment === 'pickup') {
      setDeliveryCoords(null)
      setDeliveryQuote(null)
      setDeliveryQuoteLoading(false)
    }

    if (asapOnlyMode) {
      applyAsapSelection()
      if (collectionStep < 3) setCollectionStep(3)
      return
    }

    setCollectionAsap(false)

    if (!date) {
      setTime('')
      if (collectionStep > 1) setCollectionStep(1)
      return
    }

    const nextSchedule: OpeningHourSchedule =
      nextFulfillment === 'delivery' ? 'delivery' : 'order'
    const nextSlots = getSlotsForDate(
      openingHours.filter((hour: any) => openingHourMatchesSchedule(hour, nextSchedule)),
      date,
    )

    if (!time || !nextSlots.includes(time)) {
      setTime('')
      if (collectionStep > 2) setCollectionStep(2)
    }
  }

  const requestCollectionFulfillmentSwitch = (nextFulfillment: FulfillmentMethod) => {
    if (collectionFulfillment === nextFulfillment) return
    const available =
      nextFulfillment === 'delivery' ? deliveryOpenOnPreviewDate : orderOpenOnPreviewDate
    if (!available) return
    setPendingFulfillmentSwitch(nextFulfillment)
  }

  const confirmCollectionFulfillmentSwitch = () => {
    if (!pendingFulfillmentSwitch) return
    switchCollectionFulfillment(pendingFulfillmentSwitch)
    setPendingFulfillmentSwitch(null)
  }

  // ── Mode selection ─────────────────────────────────────────────────────────

  const handleSelectMode = async (selected: 'reservation' | 'collection') => {
    setStep(1)
    setCollectionStep(1)
    setCollectionFulfillment(orderOpenOnPreviewDate ? 'pickup' : deliveryOpenOnPreviewDate ? 'delivery' : 'pickup')
    setCollectionAsap(false)
    setDate('')
    setTime('')
    setPreOrderItems([])
    setMenuItems([])
    setMenuCategories([])
    setMenuCategoryId(null)
    setLoadedMenuCategoryIds([])
    setSeatCheckError(null)
    setCollectionMenuError(null)
    setLocationError(null)
    setDeliveryCoords(null)
    setDeliveryBillingAddress(undefined)
    setDeliveryQuote(null)
    setDeliveryQuoteLoading(false)
    form.setValue('deliveryAddress', '')
    form.setValue('deliveryLocation', '')
    form.clearErrors(['deliveryAddress', 'root'])

    if (selected === 'collection' && asapOnlyMode) {
      if (!acceptAsapOrders) {
        setCollectionMenuError(t('publicBooking.errors.asapUnavailable'))
        return
      }
      setMode(selected)
      applyAsapSelection()
      setCollectionStep(3)
      return
    }

    setMode(selected)
  }

  // ── Reservation navigation ─────────────────────────────────────────────────

  const goNext = async () => {
    if (step === 3) {
      setSeatCheckLoading(true)
      setSeatCheckError(null)
      try {
        const availRes = await fetch(
          `${STRAPI_URL}/api/public/availability?slug=${encodeURIComponent(slug)}&date=${encodeURIComponent(date)}&people=${people}&time=${encodeURIComponent(time)}`,
        )
        const availJson = await availRes.json()
        const slot = availJson?.data?.requestedSlot
        if (!slot) {
          setSeatCheckError(t('publicBooking.errors.slotUnavailable'))
          return
        }
        setTableDocumentIds(slot.tableDocumentIds ?? '')
        if (allowPreOrder) {
          await fetchMenu({ force: true })
          setStep(4)
        } else {
          setStep(5)
        }
      } catch {
        setSeatCheckError(t('publicBooking.errors.availabilityFailed'))
      } finally {
        setSeatCheckLoading(false)
      }
      return
    }
    if (step < 5) setStep((s) => (s + 1) as Step)
  }

  const goBack = () => {
    if (step === 5 && !allowPreOrder) { setStep(3); return }
    if (step === 1 && allowCollectionOrders) { setMode(null); return }
    if (step > 1) setStep((s) => (s - 1) as Step)
  }

  // ── Collection navigation ──────────────────────────────────────────────────

  const mergeMenuItems = (items: any[], categoryId?: string | null) => {
    setMenuItems((current) => {
      const retained = current.filter((item: any) => !categoryId || item.category?.documentId !== categoryId)
      const byId = new Map(retained.map((item: any) => [item.documentId, item]))
      for (const item of items) byId.set(item.documentId, item)
      return Array.from(byId.values())
    })
  }

  const fetchMenuCategory = async (
    categoryId: string,
    options: { replace?: boolean } = {},
    dateValue = date,
    timeValue = time,
  ) => {
    const selectedDate = dateValue ? `&date=${encodeURIComponent(dateValue)}` : ''
    const selectedTime = timeValue ? `&time=${encodeURIComponent(timeValue)}` : ''
    const res = await fetch(
      `${STRAPI_URL}/api/public/menu?slug=${encodeURIComponent(slug)}&mode=category&categoryId=${encodeURIComponent(categoryId)}${selectedDate}${selectedTime}`,
    )
    if (!res.ok) return false
    const json = await res.json()
    if (json?.meta?.mode !== 'category') return false
    const items = json?.data ?? []
    if (options.replace) setMenuItems(items)
    else mergeMenuItems(items, categoryId)
    setLoadedMenuCategoryIds((current) => current.includes(categoryId) ? current : [...current, categoryId])
    return true
  }

  const fetchFullMenuFallback = async (dateValue = date, timeValue = time) => {
    const selectedDate = dateValue ? `&date=${encodeURIComponent(dateValue)}` : ''
    const selectedTime = timeValue ? `&time=${encodeURIComponent(timeValue)}` : ''
    const res = await fetch(
      `${STRAPI_URL}/api/public/menu?slug=${encodeURIComponent(slug)}${selectedDate}${selectedTime}`,
    )
    if (!res.ok) return false
    const json = await res.json()
    const items = json?.data ?? []
    const cats = buildPublicMenuCategories(items)
    setMenuItems(items)
    setMenuCategories(cats)
    setLoadedMenuCategoryIds(cats.map((category: any) => category.documentId).filter(Boolean))
    setMenuCategoryId((current) =>
      current && cats.some((category: any) => category.documentId === current)
        ? current
        : cats[0]?.documentId ?? null,
    )
    return true
  }

  const fetchMenu = async (options: { force?: boolean; date?: string; time?: string } = {}) => {
    if (menuLoading) return
    if (menuCategories.length > 0 && !options.force) return
    setMenuLoading(true)
    const dateValue = options.date ?? date
    const timeValue = options.time ?? time
    try {
      if (options.force && menuCategories.length > 0) {
        const currentCategoryId = menuCategoryId && menuCategories.some((category: any) => category.documentId === menuCategoryId)
          ? menuCategoryId
          : menuCategories[0]?.documentId ?? null
        if (currentCategoryId) {
          setLoadedMenuCategoryIds([currentCategoryId])
          const categoryLoaded = await fetchMenuCategory(
            currentCategoryId,
            { replace: true },
            dateValue,
            timeValue,
          )
          if (categoryLoaded) return
        }
        await fetchFullMenuFallback(dateValue, timeValue)
        return
      }

      const selectedDate = dateValue ? `&date=${encodeURIComponent(dateValue)}` : ''
      const selectedTime = timeValue ? `&time=${encodeURIComponent(timeValue)}` : ''
      const res = await fetch(
        `${STRAPI_URL}/api/public/menu?slug=${encodeURIComponent(slug)}&mode=categories${selectedDate}${selectedTime}`,
      )
      if (res.ok) {
        const json = await res.json()
        if (json?.meta?.mode !== 'categories') {
          await fetchFullMenuFallback(dateValue, timeValue)
          return
        }
        const cats = sortPublicMenuCategories(json?.data ?? [])
        if (cats.length === 0) {
          await fetchFullMenuFallback(dateValue, timeValue)
          return
        }
        const nextCategoryId = menuCategoryId && cats.some((category: any) => category.documentId === menuCategoryId)
          ? menuCategoryId
          : cats[0]?.documentId ?? null
        setMenuCategories(cats)
        setMenuCategoryId(nextCategoryId)
        if (nextCategoryId) {
          const categoryLoaded = await fetchMenuCategory(nextCategoryId, { replace: true }, dateValue, timeValue)
          if (!categoryLoaded) await fetchFullMenuFallback(dateValue, timeValue)
        }
      } else {
        await fetchFullMenuFallback(dateValue, timeValue)
      }
    } catch {
      // ignore — empty menu shown
    } finally {
      setMenuLoading(false)
    }
  }

  const selectMenuCategory = (categoryId: string) => {
    setMenuCategoryId(categoryId)
    if (loadedMenuCategoryIds.includes(categoryId) || menuLoading) return
    setMenuLoading(true)
    fetchMenuCategory(categoryId)
      .catch(() => undefined)
      .finally(() => setMenuLoading(false))
  }

  useEffect(() => {
    if (!draftRestored) return
    if (confirmed) return
    if (effectiveMode !== 'collection') return
    if (collectionStep < 3) return
    if (menuItems.length > 0 || menuLoading) return
    void fetchMenu()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionStep, confirmed, draftRestored, effectiveMode, menuItems.length, menuLoading])

  useEffect(() => {
    if (effectiveMode !== 'collection') return
    if (!asapOnlyMode) return
    if (confirmed) return
    if (!acceptAsapOrders) return

    const asapSelection = getAsapSelection()
    if (!collectionAsap || !date || !time) {
      applyAsapSelection()
    }
    if (collectionStep < 3) {
      setCollectionStep(3)
    }
    void fetchMenu({ force: true, date: asapSelection.date, time: asapSelection.time })
  }, [
    acceptAsapOrders,
    asapOnlyMode,
    collectionAsap,
    collectionFulfillment,
    collectionStep,
    confirmed,
    date,
    effectiveMode,
    slug,
    time,
  ])

  const openCollectionMenu = async (selectedDate: string, selectedTime: string, useAsap = false) => {
    setDate(selectedDate)
    setTime(selectedTime)
    setCollectionAsap(useAsap)
    setCollectionMenuError(null)
    setCollectionStep(3)
    await fetchMenu({ force: true, date: selectedDate, time: selectedTime })
  }

  const renderAsapShortcut = (className = 'mb-4') => {
    const asapSelection = getAsapSelection()
    const nearestSlot = asapSelection.time
    const asapSubtitle = acceptAsapOrders
      ? nearestSlot
        ? t('publicBooking.collection.asapSubtitleAvailableWithSlot', { slot: nearestSlot })
        : t('publicBooking.collection.asapSubtitleAvailable')
      : t('publicBooking.collection.asapSubtitleUnavailable')
    const isAsapSelected =
      collectionAsap &&
      date === asapSelection.date &&
      time === asapSelection.time

    return (
      <button
        type="button"
        disabled={!acceptAsapOrders}
        onClick={() => {
          if (!acceptAsapOrders) return
          void openCollectionMenu(asapSelection.date, asapSelection.time, true)
        }}
        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-colors text-left ${className} ${
          !acceptAsapOrders
            ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
            : isAsapSelected
            ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber)] text-[#1a1714]'
            : 'border-[var(--color-accent-amber)] text-gray-700 hover:bg-[var(--color-accent-amber-dim)]'
        }`}
      >
        <Timer className="h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold text-sm">{t('publicBooking.collection.asap')}</p>
          <p className={`text-xs mt-0.5 ${
            !acceptAsapOrders
              ? 'text-gray-400'
              : isAsapSelected
              ? 'text-[#1a1714]/70'
              : 'text-gray-400'
          }`}>
            {asapSubtitle}
          </p>
        </div>
      </button>
    )
  }

  const goNextCollection = async () => {
    if (collectionStep === 1) {
      if (!date) return
      setCollectionStep(2)
    } else if (collectionStep === 2) {
      if (!time) return
      await fetchMenu({ force: true })
      setCollectionStep(3)
    } else if (collectionStep === 3) {
      if (preOrderItems.length === 0) {
        setCollectionMenuError(t('publicBooking.errors.selectAtLeastOneItem'))
        return
      }
      setCollectionMenuError(null)
      setCollectionStep(4)
    }
  }

  const goBackCollection = () => {
    if (collectionStep === 1 || (!allowScheduledCollectionOrders && collectionStep === 3)) {
      setMode(null)
      setDate('')
      setTime('')
      setCollectionAsap(false)
      setPreOrderItems([])
      setCollectionMenuError(null)
    } else {
      setCollectionStep((s) => (s - 1) as CollectionStep)
    }
  }

  const useCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError(t('publicBooking.errors.locationUnsupported'))
      return
    }

    setLocationLoading(true)
    setLocationError(null)
    setDeliveryMapResolving(true)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = Number(position.coords.latitude.toFixed(6))
        const longitude = Number(position.coords.longitude.toFixed(6))
        setDeliveryMapDraft({ latitude, longitude })
        setDeliveryMapOpen(true)
        setLocationLoading(false)
      },
      () => {
        setLocationError(t('publicBooking.errors.locationDenied'))
        setLocationLoading(false)
        setDeliveryMapResolving(false)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    )
  }

  const openDeliveryMap = () => {
    const fallback = deliveryCoords
      ? { latitude: deliveryCoords.latitude, longitude: deliveryCoords.longitude }
      : null
    setDeliveryMapDraft(fallback)
    setDeliveryMapResolving(true)
    setDeliveryMapOpen(true)
    setLocationError(null)
  }

  const applyDeliveryLocation = (location: LocationSelection) => {
    const value = location.address || location.placeName || googleMapsUrl(location)
    const mapsUrl = googleMapsUrl(location)
    form.setValue('deliveryAddress', value, { shouldDirty: true })
    form.setValue('deliveryLocation', mapsUrl, { shouldDirty: true })
    setDeliveryBillingAddress(
      buildRevolutBillingAddress(value, undefined, location.addressComponents, 'delivery'),
    )
    setDeliveryMapResolving(false)
    form.clearErrors('deliveryAddress')
    setDeliveryCoords({ latitude: location.latitude, longitude: location.longitude })
    setDeliveryQuote(null)
    setLocationError(null)
    void requestDeliveryQuote({ latitude: location.latitude, longitude: location.longitude })
  }

  const confirmDeliveryMapLocation = () => {
    if (!deliveryMapDraft || deliveryMapResolving) return
    applyDeliveryLocation(deliveryMapDraft)
    setDeliveryMapOpen(false)
  }

  // ── Menu qty helpers ───────────────────────────────────────────────────────

  const adjustCartLineQty = (cartItemKey: string, delta: number) => {
    setPreOrderItems((prev) => {
      const existing = prev.find((i) => (i.cartItemKey ?? i.menuItemDocumentId) === cartItemKey)
      if (!existing) return prev
      const newQty = existing.quantity + delta
      if (newQty <= 0) return prev.filter((i) => (i.cartItemKey ?? i.menuItemDocumentId) !== cartItemKey)
      return prev.map((i) => ((i.cartItemKey ?? i.menuItemDocumentId) === cartItemKey ? { ...i, quantity: newQty } : i))
    })
  }

  const updateCartLineNote = (cartItemKey: string, notes: string) => {
    setPreOrderItems((prev) =>
      prev.map((line) =>
        (line.cartItemKey ?? line.menuItemDocumentId) === cartItemKey
          ? { ...line, notes }
          : line,
      ),
    )
  }

  const resetChoiceSheetState = (initialSelections: ChoiceSelectionMap = {}, quantity = 1) => {
    const safeQuantity = Math.min(12, Math.max(1, Math.round(Number(quantity) || 1)))
    const pieces = Array.from({ length: safeQuantity }, () => ({ ...initialSelections }))
    setChoiceSelections({ ...initialSelections })
    setChoiceQuantity(safeQuantity)
    setChoicePieceSelections(pieces)
    setExpandedChoicePiece(0)
  }

  const resizeChoicePieces = (nextQuantity: number) => {
    const safeQuantity = Math.min(12, Math.max(1, Math.round(nextQuantity)))
    setChoiceQuantity(safeQuantity)
    setChoicePieceSelections((prev) => {
      if (prev.length === safeQuantity) return prev
      if (prev.length > safeQuantity) return prev.slice(0, safeQuantity)
      return [
        ...prev,
        ...Array.from({ length: safeQuantity - prev.length }, () => ({} as ChoiceSelectionMap)),
      ]
    })
    setExpandedChoicePiece((current) => Math.min(current, safeQuantity - 1))
  }

  const updateChoicePieceSelection = (
    pieceIndex: number,
    group: { id: string; required: boolean },
    optionName: string,
    checked: boolean,
  ) => {
    setChoicePieceSelections((prev) =>
      prev.map((piece, index) => {
        if (index !== pieceIndex) return piece
        if (group.required) return { ...piece, [group.id]: optionName }
        const current = Array.isArray(piece[group.id]) ? piece[group.id] as string[] : []
        return {
          ...piece,
          [group.id]: checked
            ? current.filter((name) => name !== optionName)
            : [...current, optionName],
        }
      }),
    )
  }

  const toggleChoicePiece = (pieceIndex: number, expanded: boolean) => {
    const nextExpanded = expanded ? -1 : pieceIndex
    setExpandedChoicePiece(nextExpanded)
    if (nextExpanded < 0) return

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document
          .getElementById(`choice-piece-${pieceIndex}`)
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      })
    })
  }

  const buildCartItem = (item: any, selectedOptions: SelectedMenuOption[] = [], uniqueLine = false) => {
    const menuItemDocumentId = item.documentId
    const optionTotal = selectedOptions.reduce((sum, option) => sum + (Number(option.priceDelta ?? 0) || 0), 0)
    const basePrice = getItemBasePrice(item)
    const price = basePrice + optionTotal
    const nextItem: PublicOrderCartItem = {
      menuItemDocumentId,
      quantity: 1,
      name: item.name,
      price,
      basePrice,
      optionTotal,
      selectedOptions,
    }
    const baseKey = getCartItemKey(nextItem)
    nextItem.cartItemKey = uniqueLine
      ? `${baseKey}::${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      : baseKey
    return nextItem
  }

  const mergeCartItemInto = (items: PublicOrderCartItem[], nextItem: PublicOrderCartItem) => {
    const existing = items.find((line) => (line.cartItemKey ?? line.menuItemDocumentId) === nextItem.cartItemKey)
    if (existing) {
      return items.map((line) =>
        (line.cartItemKey ?? line.menuItemDocumentId) === nextItem.cartItemKey
          ? { ...line, quantity: line.quantity + nextItem.quantity }
          : line,
      )
    }
    return [...items, nextItem]
  }

  const addCartItem = (item: any, selectedOptions: SelectedMenuOption[] = []) => {
    const nextItem = buildCartItem(item, selectedOptions)
    setPreOrderItems((prev) => mergeCartItemInto(prev, nextItem))
    setCollectionMenuError(null)
  }

  const confirmWeightedCartItem = () => {
    if (!weightItem) return
    const weightGrams = itemWeightGrams()
    const minimumWeightGrams = Math.max(1, Number(weightItem.minimumWeightGrams) || 1)
    if (!Number.isInteger(weightGrams) || weightGrams < minimumWeightGrams || weightGrams > 10000000) return
    const basePrice = getItemBasePrice(weightItem)
    const nextItem: PublicOrderCartItem = {
      menuItemDocumentId: weightItem.documentId,
      quantity: 1,
      weightGrams,
      name: weightItem.name,
      price: Math.round((basePrice * weightGrams / 1000) * 100) / 100,
      basePrice,
      optionTotal: 0,
      selectedOptions: [],
    }
    nextItem.cartItemKey = `${getCartItemKey(nextItem)}::weight-${Date.now()}`
    setPreOrderItems((current) => [...current, nextItem])
    setWeightItem(null)
    setCollectionMenuError(null)
  }

  const removeCartLine = (cartItemKey: string) => {
    setPreOrderItems((prev) =>
      prev.filter((line) => (line.cartItemKey ?? line.menuItemDocumentId) !== cartItemKey),
    )
  }

  const closeChoiceSheet = () => {
    setChoiceItem(null)
    resetChoiceSheetState()
    setEditingCartLineKey(null)
  }

  const commitChoiceItems = () => {
    if (!choiceItem || !choicePickerValid) return
    const nextItems = visibleChoicePieces.map((selections) =>
      buildCartItem(choiceItem, getSelectedOptionsFromChoiceState(selections), true),
    )
    setPreOrderItems((prev) => {
      let next = editingCartLineKey
        ? prev.filter((line) => (line.cartItemKey ?? line.menuItemDocumentId) !== editingCartLineKey)
        : prev
      for (const item of nextItems) {
        next = [...next, item]
      }
      return next
    })
    setCollectionMenuError(null)
    closeChoiceSheet()
  }

  const startAddMenuItem = (item: any) => {
    if (item.soldByWeight === true) {
      setWeightItem(item)
      setWeightInput(String(Math.max(1, Number(item.minimumWeightGrams) || 500)))
      setWeightUnit('g')
      return
    }
    const groups = getChoiceGroups(item)
    if (groups.length === 0) {
      addCartItem(item)
      return
    }

    setEditingCartLineKey(null)
    setChoiceItem(item)
    resetChoiceSheetState()
  }

  const openMenuItemDetails = (item: any) => {
    if (item.soldByWeight === true) {
      startAddMenuItem(item)
      return
    }
    setEditingCartLineKey(null)
    setChoiceItem(item)
    resetChoiceSheetState()
  }

  const confirmChoiceItem = () => {
    commitChoiceItems()
  }

  const startEditCartLineOptions = (line: PublicOrderCartItem) => {
    const menuItem = menuItems.find((item) => item.documentId === line.menuItemDocumentId)
    if (!menuItem) return

    const groups = getChoiceGroups(menuItem)
    const nextSelections: Record<string, string | string[]> = {}
    for (const option of line.selectedOptions ?? []) {
      const groupId = option.group ?? 'Options'
      const group = groups.find((entry) => entry.id === groupId)
      if (group?.required) {
        nextSelections[groupId] = option.name
      } else {
        const current = Array.isArray(nextSelections[groupId]) ? nextSelections[groupId] as string[] : []
        nextSelections[groupId] = [...current, option.name]
      }
    }

    setEditingCartLineKey(line.cartItemKey ?? line.menuItemDocumentId)
    setChoiceItem(menuItem)
    resetChoiceSheetState(nextSelections, line.quantity)
    setOrderSummaryOpen(false)
  }

  const continueFromOrderSummary = () => {
    setOrderSummaryOpen(false)
    if (effectiveMode === 'collection' && collectionStep === 3) {
      void goNextCollection()
      return
    }
    if (effectiveMode === 'reservation' && step === 4) setStep(5)
  }

  const getCartItemGroups = (items: PublicOrderCartItem[] = preOrderItems) => {
    const groups: Array<{ key: string; name: string; items: PublicOrderCartItem[] }> = []
    const indexByKey = new Map<string, number>()

    const sortByMostExtras = (groupItems: PublicOrderCartItem[]) =>
      [...groupItems].sort((a, b) => {
        const optionDiff = (b.selectedOptions?.length ?? 0) - (a.selectedOptions?.length ?? 0)
        if (optionDiff !== 0) return optionDiff
        const priceDiff = Number(b.price ?? 0) - Number(a.price ?? 0)
        if (priceDiff !== 0) return priceDiff
        return String(a.cartItemKey ?? a.menuItemDocumentId).localeCompare(String(b.cartItemKey ?? b.menuItemDocumentId))
      })

    for (const item of items) {
      const key = item.menuItemDocumentId || item.name
      const existingIndex = indexByKey.get(key)
      if (existingIndex == null) {
        indexByKey.set(key, groups.length)
        groups.push({ key, name: item.name, items: [item] })
      } else {
        groups[existingIndex].items.push(item)
      }
    }

    return groups.map((group) => ({
      ...group,
      items: sortByMostExtras(group.items),
    }))
  }

  const getOrderedCartItems = (items: PublicOrderCartItem[] = preOrderItems) =>
    getCartItemGroups(items).flatMap((group) => group.items)

  const FulfillmentSelector = ({ className = '' }: { className?: string } = {}) => {
  useUiLanguage()

    const currentIsDelivery = collectionFulfillment === 'delivery'
    const nextFulfillment: FulfillmentMethod = currentIsDelivery ? 'pickup' : 'delivery'
    const nextAvailable = nextFulfillment === 'delivery' ? deliveryOpenOnPreviewDate : orderOpenOnPreviewDate
    const CurrentIcon = currentIsDelivery ? Bike : Package
    const OppositeIcon = currentIsDelivery ? Package : Bike
    const currentLabel = currentIsDelivery ? t('publicBooking.fulfillment.delivery') : translateUi("Collection")
    const oppositeLabel = currentIsDelivery ? translateUi("Collection") : t('publicBooking.fulfillment.delivery')

    return (
      <div className={`flex min-w-0 items-center rounded-full border border-gray-200 bg-gray-50 p-0.5 ${className}`}>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-950 shadow-sm sm:text-sm">
          <CurrentIcon className="h-4 w-4 shrink-0" />
          <span className="truncate">{currentLabel}</span>
        </div>
        <button
          type="button"
          aria-label={translateUi("Switch to {{value0}}", { value0: oppositeLabel })}
          title={translateUi("Switch to {{value0}}", { value0: oppositeLabel })}
          disabled={!nextAvailable}
          onClick={() => requestCollectionFulfillmentSwitch(nextFulfillment)}
          className={`ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
            nextAvailable
              ? 'text-gray-500 hover:bg-white hover:text-gray-950 hover:shadow-sm'
              : 'cursor-not-allowed text-gray-300'
          }`}
        >
          <OppositeIcon className="h-4 w-4" />
        </button>
      </div>
    )
  }

  const CollectionSummaryBar = () => {
  useUiLanguage()

    const firstName = String(form.watch('name') ?? '').trim().split(/\s+/)[0]
    const labels = allowScheduledCollectionOrders ? COLLECTION_STEP_LABELS : ASAP_COLLECTION_STEP_LABELS
    const visualStep = allowScheduledCollectionOrders ? collectionStep : Math.max(collectionStep - 2, 1)

    return (
      <StepIndicator
        labels={labels}
        visualStep={visualStep}
        summary={(
          <div className="flex min-w-max items-center gap-2 text-xs font-semibold text-gray-700">
            <span className="inline-flex items-center gap-1.5">
              {collectionFulfillment === 'delivery' ? (
                <Bike className="h-4 w-4 shrink-0 text-gray-500" />
              ) : (
                <Package className="h-4 w-4 shrink-0 text-gray-500" />
              )}
              {collectionFulfillment === 'delivery' ? t('publicBooking.fulfillment.delivery') : translateUi("Collection")}
            </span>
            <span className="text-gray-300">/</span>
            <span className="inline-flex items-center gap-1.5 text-gray-500">
              <Clock className="h-4 w-4 shrink-0" />
              {time ? (collectionAsap ? t('publicBooking.summary.asapWithTime', { time }) : time) : t('publicBooking.stepLabels.time')}
            </span>
            <span className="text-gray-300">/</span>
            <span className="inline-flex items-center gap-1.5 text-gray-500">
              <ShoppingCart className="h-4 w-4 shrink-0" />
              {cartItemCount > 0 ? formatMoney(orderGrandTotal) : translateUi("Cart")}
            </span>
            <span className="text-gray-300">/</span>
            <span className="inline-flex items-center gap-1.5 text-gray-500">
              <User className="h-4 w-4 shrink-0" />
              {firstName || t('publicBooking.stepLabels.contact')}
            </span>
          </div>
        )}
      />
    )
  }

  // ── Submit ─────────────────────────────────────────────────────────────────

  const onSubmit = async (data: ContactForm) => {
    const customAnswers: Record<string, unknown> = {}
    for (const q of questions) customAnswers[q.label] = data[`q_${q.id}`]

    if (effectiveMode === 'collection' && (!date || !time)) {
      form.setError('root', {
        message: t('publicBooking.errors.chooseTimeBeforeOrder', {
          kind: collectionFulfillment === 'delivery'
            ? t('publicBooking.fulfillment.delivery').toLowerCase()
            : t('publicBooking.fulfillment.collection').toLowerCase(),
        }),
      })
      setCollectionStep(date ? 2 : 1)
      return
    }

    if (effectiveMode === 'collection' && collectionFulfillment === 'delivery' && !data.deliveryAddress?.trim()) {
      form.setError('deliveryAddress', {
        message: t('publicBooking.errors.deliveryAddressRequired'),
      })
      return
    }
    if (effectiveMode === 'collection' && collectionFulfillment === 'delivery' && !data.deliveryLocation?.trim()) {
      form.setError('deliveryAddress', {
        message: t('publicBooking.errors.deliveryGpsRequired'),
      })
      return
    }
    if (
      effectiveMode === 'collection' &&
      collectionFulfillment === 'delivery' &&
      deliveryRequiresGps &&
      !deliveryCoords
    ) {
      form.setError('deliveryAddress', {
        message: t('publicBooking.errors.deliveryGpsRequired'),
      })
      return
    }
    if (effectiveMode === 'collection' && !hasWeightedItems && paymentMethod === 'card' && !revolutBillingAddress) {
      if (collectionFulfillment === 'delivery') {
        form.setError('deliveryAddress', {
          message: t('publicBooking.errors.deliveryBillingAddressRequired'),
        })
      } else {
        form.setError('root', {
          message: t('publicBooking.errors.restaurantBillingAddressMissing'),
        })
      }
      return
    }

    try {
      const orderedCartItems = getOrderedCartItems()
      if (effectiveMode === 'collection') {
        const result = await createPublicRequest.mutateAsync({
          restaurantSlug: slug,
          date,
          time,
          people: 1,
          asap: collectionAsap || undefined,
          bookingKind: 'order',
          source: 'website',
          fulfillmentMethod: collectionFulfillment,
          paymentMethod: onlinePaymentsAvailable && !hasWeightedItems ? paymentMethod : 'pay_on_arrival',
          guest: { name: data.name, phone: data.phone, email: data.email || undefined },
          message: data.message,
          deliveryAddress:
            collectionFulfillment === 'delivery' ? data.deliveryAddress?.trim() || undefined : undefined,
          deliveryLocation:
            collectionFulfillment === 'delivery' ? data.deliveryLocation?.trim() || undefined : undefined,
          deliveryLatitude:
            collectionFulfillment === 'delivery' && deliveryCoords ? deliveryCoords.latitude : undefined,
          deliveryLongitude:
            collectionFulfillment === 'delivery' && deliveryCoords ? deliveryCoords.longitude : undefined,
          couponCode: couponPreview?.code ?? undefined,
          customAnswers,
          acceptedTerms: true,
          preOrderItems: orderedCartItems.map((i) => ({
            menuItemDocumentId: i.menuItemDocumentId,
            quantity: i.quantity,
            ...(i.weightGrams != null ? { weightGrams: i.weightGrams } : {}),
            notes: i.notes?.trim() || undefined,
            selectedOptions: i.selectedOptions?.length ? i.selectedOptions : undefined,
          })),
        })
        setMode('collection')
        setConfirmationId(result.data?.bookosId ?? result.data?.documentId ?? '')
        setBookingDocumentId(result.data?.documentId ?? null)
        setCollectionOrderStatus('request')
        setEstimatedReadyMinutes(null)
        setEstimatedReadyAt(null)
        trackPwaInstall(slug, 'customer_order', {
          name: data.name,
          phone: data.phone,
          email: data.email || undefined,
        })
        if (result.data?.documentId) {
          const subtotal = preOrderItems.reduce((sum, item) => sum + getCartLineTotal(item), 0)
          const deliveryFee = Number(result.data.deliveryFee ?? deliveryQuote?.deliveryFee ?? 0)
          const nextPersistedOrder: PersistedPublicOrder = {
            documentId: result.data.documentId,
            bookosId: result.data.bookosId ?? result.data.documentId,
            statusUrl: result.data.statusUrl ?? `/restaurants/${slug}/orders/${result.data.documentId}`,
            date,
            time,
            fulfillmentMethod: collectionFulfillment,
            asap: collectionAsap,
            status: 'request',
            estimatedReadyMinutes: null,
            estimatedReadyAt: null,
            subtotal,
            deliveryDistanceKm: Number(result.data.deliveryDistanceKm ?? deliveryQuote?.distanceKm ?? 0),
            deliveryFee,
            deliveryChargePerKm: Number(result.data.deliveryChargePerKm ?? deliveryQuote?.deliveryChargePerKm ?? 0),
            deliveryFlatFee: Number(result.data.deliveryFlatFee ?? deliveryQuote?.deliveryFlatFee ?? 0),
            paymentMethod: result.data.paymentMethod === 'card' ? 'card' : 'pay_on_arrival',
            paymentStatus:
              result.data.paymentStatus === 'paid' ||
              result.data.paymentStatus === 'pending' ||
              result.data.paymentStatus === 'failed' ||
              result.data.paymentStatus === 'refunded'
                ? result.data.paymentStatus
                : 'unpaid',
            paymentProvider: result.data.paymentProvider ?? null,
            paymentProviderAccountId: result.data.paymentProviderAccountId ?? null,
            paymentCheckoutUrl: result.data.paymentCheckoutUrl ?? null,
            paymentCheckoutToken: result.data.paymentCheckoutToken ?? null,
            paymentPublicToken: result.data.paymentPublicToken ?? orderSettings?.revolutPublicToken ?? null,
            paymentAmount: result.data.paymentAmount == null ? undefined : Number(result.data.paymentAmount),
            paymentCurrency: result.data.paymentCurrency ?? currency,
            paidAt: result.data.paidAt ?? null,
            discountAmount: result.data.discountAmount == null ? undefined : Number(result.data.discountAmount),
            discountCode: result.data.discountCode ?? null,
            coupon: result.data.coupon ?? null,
            total: Number(result.data.total ?? subtotal + deliveryFee),
            itemCount: preOrderItems.reduce((sum, item) => sum + item.quantity, 0),
            items: orderedCartItems,
            createdAt: new Date().toISOString(),
          }
          setPersistedOrder(nextPersistedOrder)
          writePersistedOrder(slug, nextPersistedOrder)
          if (nextPersistedOrder.paymentMethod === 'card') {
            if (nextPersistedOrder.paymentCheckoutToken) {
              setPaymentCheckoutError(null)
              setPaymentCheckoutOpen(true)
              return
            }
            if (nextPersistedOrder.paymentCheckoutUrl) {
              window.location.assign(nextPersistedOrder.paymentCheckoutUrl)
              return
            }
            form.setError('root', {
              get message() { return translateUi("Card payment was created, but checkout is not available. Please contact the restaurant.") },
            })
            return
          }
        }
        setConfirmed(true)
      } else {
        const result = await createPublicRequest.mutateAsync({
          restaurantSlug: slug,
          date,
          time,
          people,
          bookingKind: 'reservation',
          source: 'website',
          guest: { name: data.name, phone: data.phone, email: data.email || undefined },
          message: data.message,
          customAnswers,
          acceptedTerms: true,
          tableDocumentIds: tableDocumentIds || undefined,
          preOrderItems:
            preOrderItems.length > 0
              ? orderedCartItems.map((i) => ({
                  menuItemDocumentId: i.menuItemDocumentId,
                  quantity: i.quantity,
                  ...(i.weightGrams != null ? { weightGrams: i.weightGrams } : {}),
                  notes: i.notes?.trim() || undefined,
                  selectedOptions: i.selectedOptions?.length ? i.selectedOptions : undefined,
                }))
              : undefined,
        })
        trackPwaInstall(slug, 'reservation', {
          name: data.name,
          phone: data.phone,
          email: data.email || undefined,
        })
        setConfirmationId(result.data?.bookosId ?? result.data?.documentId ?? '')
        setConfirmed(true)
      }
    } catch (err) {
      form.setError('root', {
        message: err instanceof Error ? err.message : t('publicBooking.errors.submitFailed'),
      })
    }
  }

  // ── Menu grid (shared between pre-order and collection) ────────────────────

  const cartItemCount = preOrderItems.reduce((sum, item) => sum + item.quantity, 0)
  const couponScopeKey = useMemo(
    () => JSON.stringify({
      fulfillment: collectionFulfillment,
      deliveryFee: collectionFulfillment === 'delivery' ? Number(deliveryQuote?.deliveryFee ?? deliveryFlatFee) : 0,
      items: preOrderItems.map((item) => ({
        id: item.menuItemDocumentId,
        qty: item.quantity,
        options: item.selectedOptions ?? [],
      })),
    }),
    [collectionFulfillment, deliveryFlatFee, deliveryQuote?.deliveryFee, preOrderItems],
  )
  const couponScopeRef = useRef('')

  const removeCoupon = () => {
    setCouponCode('')
    setCouponPreview(null)
    setCouponError(null)
    restoredCouponCodeRef.current = null
  }

  const validateCouponCode = async (rawCode: string, options: { showEmptyErrors?: boolean } = {}) => {
    const code = rawCode.trim()
    if (!code) {
      if (options.showEmptyErrors !== false) setCouponError(translateUi("Enter a coupon code."))
      return
    }
    const orderedCartItems = getOrderedCartItems()
    if (orderedCartItems.length === 0) {
      setCouponPreview(null)
      if (options.showEmptyErrors !== false) setCouponError(translateUi("Add items before applying a coupon."))
      return
    }

    setCouponLoading(true)
    setCouponError(null)
    try {
      const result = await validatePublicCoupon({
        restaurantSlug: slug,
        code,
        fulfillmentMethod: collectionFulfillment,
        deliveryFee: collectionFulfillment === 'delivery' ? Number(deliveryQuote?.deliveryFee ?? deliveryFlatFee) : 0,
        preOrderItems: orderedCartItems.map((i) => ({
          menuItemDocumentId: i.menuItemDocumentId,
          quantity: i.quantity,
          ...(i.weightGrams != null ? { weightGrams: i.weightGrams } : {}),
          notes: i.notes?.trim() || undefined,
          selectedOptions: i.selectedOptions?.length ? i.selectedOptions : undefined,
        })),
      })
      setCouponPreview(result.data)
      setCouponCode(result.data.code)
    } catch (err) {
      setCouponPreview(null)
      setCouponError(err instanceof Error ? err.message : translateUi("Coupon code is not valid."))
    } finally {
      setCouponLoading(false)
    }
  }

  const applyCoupon = async () => validateCouponCode(couponCode, { showEmptyErrors: true })

  useEffect(() => {
    const restoredCouponCode = restoredCouponCodeRef.current
    if (!draftRestored || !restoredCouponCode || preOrderItems.length === 0) return
    restoredCouponCodeRef.current = null
    void validateCouponCode(restoredCouponCode, { showEmptyErrors: false })
  }, [draftRestored, preOrderItems.length])

  useEffect(() => {
    if (!couponScopeRef.current) {
      couponScopeRef.current = couponScopeKey
      return
    }
    if (couponScopeRef.current !== couponScopeKey) {
      couponScopeRef.current = couponScopeKey
      if (couponPreview?.code) {
        void validateCouponCode(couponPreview.code, { showEmptyErrors: false })
      } else {
        setCouponError(null)
      }
    }
  }, [couponScopeKey, couponPreview?.code])

  const renderOrderSummaryButton = (compact = false, className = '') => (
    <button
      type="button"
      onClick={() => setOrderSummaryOpen(true)}
      aria-label={translateUi("Open cart")}
      className={`relative inline-flex items-center justify-between overflow-visible rounded-full border border-gray-200 bg-white text-sm font-semibold text-gray-900 shadow-sm transition hover:border-gray-300 hover:shadow-md ${
        compact ? 'h-11 min-w-11 justify-center gap-1.5 px-3' : 'w-full gap-3 px-4 py-2.5'
      } ${className}`}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <ShoppingCart className={compact ? 'h-5 w-5 shrink-0' : 'h-4 w-4 shrink-0'} />
        {compact && cartItemCount > 0 && (
          <span className="absolute right-1 top-1 z-10 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--color-accent-amber)] px-1 text-[10px] font-bold leading-none text-[#1a1714] ring-2 ring-white">
            {cartItemCount}
          </span>
        )}
        <span className={compact ? 'hidden truncate sm:inline' : 'truncate'}>
          {cartItemCount > 0 ? translateUi("{{value0}} item{{value1}}", { value0: cartItemCount, value1: cartItemCount === 1 ? '' : 's' }) : translateUi("Your order")}
        </span>
      </span>
      <span className={compact ? 'hidden shrink-0 text-gray-500 sm:inline' : 'shrink-0 text-gray-500'}>{formatMoney(orderGrandTotal)}</span>
    </button>
  )

  const renderOrderSummaryItems = (emptyClassName = 'rounded-2xl border border-dashed border-gray-200 px-4 py-8 text-center') => {
    if (preOrderItems.length === 0) {
      return (
        <div className={emptyClassName}>
          <ShoppingCart className="mx-auto mb-3 h-6 w-6 text-gray-300" />
          <p className="text-sm font-medium text-gray-900">{translateUi("Your order is empty")}</p>
          <p className="mt-1 text-xs text-gray-500">{translateUi("Add something from the menu to review it here.")}</p>
        </div>
      )
    }

    const renderCartLine = (item: PublicOrderCartItem, grouped = false) => {
      const itemKey = item.cartItemKey ?? item.menuItemDocumentId
      const menuItem = menuItems.find((entry) => entry.documentId === item.menuItemDocumentId)
      const hasOptions = (item.selectedOptions?.length ?? 0) > 0
      const canChangeOptions = getChoiceGroups(menuItem).length > 0
      const optionLabels = (item.selectedOptions ?? []).map(formatSelectedOptionLabel)
      const extrasExpanded = expandedCartExtras[itemKey] === true
      const visibleOptionLabels = extrasExpanded ? optionLabels : optionLabels.slice(0, 2)
      const hiddenExtraCount = Math.max(0, optionLabels.length - visibleOptionLabels.length)

      return (
        <div key={itemKey} className={`rounded-2xl border bg-gray-50/70 p-3 ${grouped ? 'border-[var(--color-accent-amber)]' : 'border-gray-100'}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{item.name}</p>
              {hasOptions && (
                <div className="mt-1 space-y-1">
                  {visibleOptionLabels.map((label, index) => (
                    <p key={`${label}-${index}`} className="text-xs leading-4 text-gray-500">
                      {label}
                    </p>
                  ))}
                  {optionLabels.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedCartExtras((current) => ({
                          ...current,
                          [itemKey]: !extrasExpanded,
                        }))
                      }}
                      className="text-xs font-semibold text-[var(--color-accent-amber)] underline underline-offset-2"
                    >
                      {extrasExpanded ? translateUi("Show less") : translateUi("Show {{value0}} more", { value0: hiddenExtraCount })}
                    </button>
                  )}
                </div>
              )}
            </div>
            <span className="shrink-0 text-sm font-semibold text-gray-900">
              {formatMoney(getCartLineTotal(item))}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            {grouped ? (
              <>
                <span className="text-xs font-semibold text-gray-500">
                  {item.quantity > 1 ? translateUi("{{value0}} pieces", { value0: item.quantity }) : translateUi("1 piece")}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  {canChangeOptions && (
                    <button
                      type="button"
                      onClick={() => startEditCartLineOptions(item)}
                      className="text-xs font-semibold text-gray-500 underline underline-offset-4 hover:text-gray-900"
                    >
                      {translateUi("Change extras")}</button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeCartLine(itemKey)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-red-100 bg-white text-red-500 transition hover:border-red-200 hover:bg-red-50"
                    aria-label={translateUi("Remove {{value0}}", { value0: item.name })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustCartLineQty(itemKey, -1)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-400"
                    aria-label={translateUi("Decrease {{value0}}", { value0: item.name })}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-7 text-center text-sm font-bold text-gray-900">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => adjustCartLineQty(itemKey, 1)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700"
                    aria-label={translateUi("Increase {{value0}}", { value0: item.name })}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {canChangeOptions && (
                  <button
                    type="button"
                    onClick={() => startEditCartLineOptions(item)}
                    className="text-xs font-semibold text-gray-500 underline underline-offset-4 hover:text-gray-900"
                  >
                    {translateUi("Change extras")}</button>
                )}
              </>
            )}
          </div>

          <textarea
            value={item.notes ?? ''}
            onChange={(event) => updateCartLineNote(itemKey, event.target.value)}
            rows={2}
            placeholder={t('publicBooking.menu.itemNotePlaceholder')}
            className="mt-3 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 placeholder:text-gray-400 focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10"
          />
        </div>
      )
    }

    return (
      <div className="space-y-3">
        {getCartItemGroups().map((group) => {
          if (group.items.length === 1) return renderCartLine(group.items[0])

          const groupQty = group.items.reduce((sum, item) => sum + item.quantity, 0)
          const groupTotal = group.items.reduce((sum, item) => sum + getCartLineTotal(item), 0)
          const menuItem = menuItems.find((entry) => entry.documentId === group.key)
          const latestLine = group.items[group.items.length - 1]
          const latestLineKey = latestLine?.cartItemKey ?? latestLine?.menuItemDocumentId

          return (
            <section key={group.key} className="rounded-2xl border border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)] p-2">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="min-w-[8rem] flex-1">
                  <p className="truncate text-sm font-semibold text-gray-950">{group.name}</p>
                  <p className="text-xs text-gray-500">
                    {group.items.length} {" "}{translateUi("variation")}{group.items.length === 1 ? '' : 's'} - {groupQty} {" "}{translateUi("item")}{groupQty === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-3">
                  <div className="flex items-center gap-2 rounded-full bg-white px-1.5 py-1 shadow-sm">
                    <button
                      type="button"
                      onClick={() => {
                        if (latestLineKey) adjustCartLineQty(latestLineKey, -1)
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-400"
                      aria-label={translateUi("Decrease {{value0}}", { value0: group.name })}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-7 text-center text-sm font-bold text-gray-950">{groupQty}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (menuItem) startAddMenuItem(menuItem)
                      }}
                      disabled={!menuItem}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                      aria-label={translateUi("Add another {{value0}}", { value0: group.name })}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="text-sm font-semibold text-gray-950">{formatMoney(groupTotal)}</span>
                </div>
              </div>
              <div className="space-y-2">
                {group.items.map((item) => renderCartLine(item, true))}
              </div>
            </section>
          )
        })}
      </div>
    )
  }

  const renderCouponBox = () => (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
            <TicketPercent className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-gray-900">{translateUi("Coupon code")}</p>
            <p className="text-xs text-gray-500">{translateUi("Apply a restaurant discount.")}</p>
          </div>
        </div>
        {couponPreview && (
          <button type="button" onClick={removeCoupon} className="text-xs font-semibold text-gray-500 underline underline-offset-4 hover:text-gray-900">
            {translateUi("Remove")}</button>
        )}
      </div>

      <div className="flex gap-2">
        <input
          value={couponCode}
          onChange={(event) => {
            setCouponCode(event.target.value.toUpperCase())
            setCouponError(null)
            setCouponPreview(null)
          }}
          placeholder="WELCOME10"
          className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold uppercase tracking-[0.12em] text-gray-900 placeholder:font-normal placeholder:tracking-normal placeholder:text-gray-400 focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10"
        />
        <Button type="button" variant="secondary" onClick={applyCoupon} loading={couponLoading} disabled={preOrderItems.length === 0}>
          {translateUi("Apply")}</Button>
      </div>

      {couponPreview && (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-green-50 px-3 py-2 text-sm">
          <span className="font-medium text-green-800">{couponPreview.label || couponPreview.code}</span>
          <span className="font-bold text-green-800">-{formatMoney(couponPreview.discountAmount)}</span>
        </div>
      )}
      {couponError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{couponError}</span>
        </div>
      )}
    </div>
  )

  const renderOrderSummaryModal = () => {
    if (!orderSummaryOpen) return null

    return (
      <FullWidthBottomSheet open={orderSummaryOpen} onClose={() => setOrderSummaryOpen(false)}>
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <div>
              <p className="text-base font-semibold text-gray-900">{translateUi("Your order")}</p>
              <p className="text-xs text-gray-500">
                {cartItemCount > 0 ? translateUi("{{value0}} item{{value1}} selected", { value0: cartItemCount, value1: cartItemCount === 1 ? '' : 's' }) : translateUi("Nothing selected yet")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOrderSummaryOpen(false)}
              className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              aria-label={translateUi("Close order summary")}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            <div className="space-y-4">
              {renderOrderSummaryItems()}
            </div>
          </div>

          <div className="shrink-0 border-t border-gray-100 bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-gray-500">{translateUi("Subtotal")}</span>
              <span className="font-semibold text-gray-900">{formatMoney(orderSubtotal)}</span>
            </div>
            {orderDeliveryFee > 0 && (
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-gray-500">{translateUi("Delivery")}</span>
                <span className="font-semibold text-gray-900">{formatMoney(orderDeliveryFee)}</span>
              </div>
            )}
            {orderDiscountAmount > 0 && (
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-green-700">{translateUi("Discount")}{orderDiscountCode ? ` (${orderDiscountCode})` : ''}</span>
                <span className="font-semibold text-green-700">-{formatMoney(orderDiscountAmount)}</span>
              </div>
            )}
            <div className="mb-3 flex items-center justify-between border-t border-gray-100 pt-3 text-sm">
              <span className="font-semibold text-gray-900">{translateUi("Total")}</span>
              <span className="font-bold text-gray-950">{formatMoney(orderGrandTotal)}</span>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setOrderSummaryOpen(false)}>
                {translateUi("Add more")}</Button>
              <Button type="button" className="flex-1 lg:hidden" disabled={preOrderItems.length === 0} onClick={continueFromOrderSummary}>
                {translateUi("Continue")}</Button>
            </div>
          </div>
      </FullWidthBottomSheet>
    )
  }

  const renderPaymentCheckoutModal = () => {
    if (!paymentCheckoutOpen || !persistedOrder) return null

    const orderToken = persistedOrder.paymentCheckoutToken ?? null
    const publicToken = persistedOrder.paymentPublicToken ?? orderSettings?.revolutPublicToken ?? null
    const isStripe = persistedOrder.paymentProvider === 'stripe'
    const canShowRevolutCheckout = Boolean(
      !isStripe && orderToken && publicToken && persistedOrder.paymentStatus === 'pending',
    )
    const canShowStripeCheckout = Boolean(
      isStripe && orderToken && publicToken && persistedOrder.paymentStatus === 'pending',
    )
    const paymentTerminalMessage =
      persistedOrder.paymentStatus === 'failed'
        ? 'Payment was not completed. This order was cancelled and was not sent to the restaurant. Start a new order to try again.'
        : persistedOrder.paymentStatus === 'refunded'
          ? 'This payment was refunded. Start a new order if you still want to place an order.'
          : persistedOrder.paymentStatus === 'unpaid'
            ? 'Payment was not confirmed. Start a new order to try again.'
            : null
    const paymentAmount = Number(persistedOrder.paymentAmount ?? persistedOrder.total ?? orderGrandTotal)
    const paymentAmountLabel = formatMoney(paymentAmount)

    return (
      <FullWidthBottomSheet
        open={paymentCheckoutOpen}
        onClose={() => setPaymentCheckoutOpen(false)}
        className="revolut-checkout-overlay"
        contentClassName="revolut-checkout-dialog !h-dvh !max-h-dvh !w-[100dvw] !max-w-none !rounded-none !bg-[var(--color-bg-surface)] sm:!h-[94dvh] sm:!max-h-[94dvh] sm:!rounded-t-3xl lg:!h-dvh lg:!max-h-dvh lg:!w-[min(580px,48vw)] lg:!rounded-l-3xl lg:!rounded-tr-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] text-[var(--color-accent-amber)]">
              <CreditCard className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-semibold text-[var(--color-text-primary)]">{translateUi("Complete payment")}</p>
              <p className="text-xs text-[var(--color-text-secondary)]">{translateUi("Secure checkout powered by")}{" "}{isStripe ? 'Stripe' : 'Revolut'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPaymentCheckoutOpen(false)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] transition hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-amber)]"
            aria-label={translateUi("Close payment")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--color-bg-surface)] px-4 py-4 sm:px-6 sm:py-5">
          <div className="mb-4 flex items-center justify-between gap-4 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-4 py-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">{translateUi("Amount due")}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{translateUi("Pay securely by card")}</p>
            </div>
            <p className="shrink-0 text-xl font-bold tracking-tight text-[var(--color-text-primary)]">{paymentAmountLabel}</p>
          </div>
          {paymentCheckoutLoading && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2.5 text-xs font-medium text-[var(--color-text-secondary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-accent-amber)]" />
              {translateUi("Checking payment status...")}</div>
          )}
          {paymentCheckoutError && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{paymentCheckoutError}</span>
            </div>
          )}
          {paymentTerminalMessage ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-5 text-center">
              <AlertCircle className="mx-auto mb-3 h-6 w-6 text-amber-700" />
              <p className="text-sm leading-6 text-amber-900">{paymentTerminalMessage}</p>
              <Button
                type="button"
                className="mt-4"
                onClick={() => window.location.assign(`/restaurants/${encodeURIComponent(slug)}`)}
              >
                {translateUi("Start a new order")}</Button>
            </div>
          ) : canShowStripeCheckout ? (
            <StripeEmbeddedCheckout
              clientSecret={orderToken!}
              publishableKey={publicToken!}
              accountId={persistedOrder.paymentProviderAccountId}
              onComplete={async () => {
                setPaymentCheckoutLoading(true)
                setPaymentCheckoutError(null)
                const updatedOrder = await refreshPersistedPaymentStatusUntilSettled().catch(() => null)
                setPaymentCheckoutLoading(false)
                if (updatedOrder?.paymentStatus === 'paid') {
                  setPaymentCheckoutOpen(false)
                  restorePersistedOrder(updatedOrder)
                  return
                }
                setPaymentCheckoutError(translateUi("Payment is still being confirmed. Please keep this page open for a moment."))
              }}
              onError={setPaymentCheckoutError}
            />
          ) : canShowRevolutCheckout ? (
            <RevolutLightCheckout
              orderToken={orderToken!}
              publicToken={publicToken!}
              environment={orderSettings?.revolutEnvironment ?? 'sandbox'}
              name={form.getValues('name')}
              email={form.getValues('email') || undefined}
              billingAddress={revolutBillingAddress}
              amount={paymentAmount}
              currency={persistedOrder.paymentCurrency ?? currency}
              onSuccess={async () => {
                setPaymentCheckoutLoading(true)
                setPaymentCheckoutError(null)
                const updatedOrder = await refreshPersistedPaymentStatusUntilSettled().catch(() => null)
                setPaymentCheckoutLoading(false)
                if (updatedOrder?.paymentStatus === 'paid') {
                  setPaymentCheckoutOpen(false)
                  restorePersistedOrder(updatedOrder)
                  return
                }
                if (updatedOrder?.paymentStatus === 'failed' || updatedOrder?.paymentStatus === 'refunded') {
                  setPaymentCheckoutError(translateUi("Payment could not be confirmed. Please try again or choose pay on arrival."))
                  return
                }
                setPaymentCheckoutError(translateUi("Payment is still being confirmed. Please keep this page open for a moment."))
              }}
              onError={(message) => {
                setPaymentCheckoutError(message)
              }}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-gray-200 px-4 py-8 text-center">
              <CreditCard className="mx-auto mb-3 h-6 w-6 text-gray-300" />
              <p className="text-sm font-semibold text-gray-900">{isStripe ? 'Stripe' : 'Revolut'} {" "}{translateUi("Checkout is not available")}</p>
              <p className="mt-1 text-xs text-gray-500">
                {isStripe ? 'Stripe' : 'Revolut'} {" "}{translateUi("did not return the credentials needed to render the checkout widget.")}</p>
              {persistedOrder.paymentCheckoutUrl && (
                <Button
                  type="button"
                  className="mt-4"
                  onClick={() => window.location.assign(persistedOrder.paymentCheckoutUrl!)}
                >
                  {translateUi("Open")}{" "}{isStripe ? 'Stripe' : 'Revolut'} {" "}{translateUi("checkout")}{" "}<ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      </FullWidthBottomSheet>
    )
  }

  const renderFulfillmentSwitchSheet = () => {
    const switchingToDelivery = pendingFulfillmentSwitch === 'delivery'
    const label = switchingToDelivery ? t('publicBooking.fulfillment.delivery') : translateUi("Collection")
    const Icon = switchingToDelivery ? Bike : Package

    return (
      <FullWidthBottomSheet
        open={!!pendingFulfillmentSwitch}
        onClose={() => setPendingFulfillmentSwitch(null)}
        contentClassName="h-auto min-h-[34dvh]"
      >
            <div className="px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-700">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-gray-950">{translateUi("Switch to")}{" "}{label}?</h3>
                  <p className="mt-1 text-sm leading-6 text-gray-500">
                    {translateUi("Your selected date, time and cart will be kept when possible. If that time is not available for")}{" "}{label.toLowerCase()}{translateUi(", you will choose a new time.")}</p>
                </div>
              </div>
              <div className="mt-5 flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setPendingFulfillmentSwitch(null)}
                >
                  {translateUi("Cancel")}</Button>
                <Button type="button" className="flex-1" onClick={confirmCollectionFulfillmentSwitch}>
                  {translateUi("Switch")}</Button>
              </div>
            </div>
      </FullWidthBottomSheet>
    )
  }

  const renderDesktopBasket = () => (
    <aside className="hidden h-screen min-h-0 shrink-0 border-l border-gray-100 bg-white lg:flex lg:w-[34%] xl:w-[36%]">
      <div className="flex min-h-0 w-full flex-col px-6 py-6 xl:px-8">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-gray-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{translateUi("Basket")}</p>
            <h2 className="mt-1 text-xl font-semibold text-gray-950">{translateUi("Your order")}</h2>
          </div>
          <div className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-700">
            {cartItemCount} {" "}{translateUi("item")}{cartItemCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto py-4 pr-1">
          <div className="space-y-4">
            {renderOrderSummaryItems('rounded-2xl border border-dashed border-gray-200 px-5 py-10 text-center')}
          </div>
        </div>

        <div className="shrink-0 border-t border-gray-100 pt-4">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="text-gray-500">{translateUi("Subtotal")}</span>
            <span className="text-lg font-semibold text-gray-950">{formatMoney(orderSubtotal)}</span>
          </div>
          {orderDeliveryFee > 0 && (
            <div className="mb-4 flex items-center justify-between text-sm">
              <span className="text-gray-500">{translateUi("Delivery")}</span>
              <span className="text-lg font-semibold text-gray-950">{formatMoney(orderDeliveryFee)}</span>
            </div>
          )}
          {orderDiscountAmount > 0 && (
            <div className="mb-4 flex items-center justify-between text-sm">
              <span className="text-green-700">{translateUi("Discount")}{orderDiscountCode ? ` (${orderDiscountCode})` : ''}</span>
              <span className="text-lg font-semibold text-green-700">-{formatMoney(orderDiscountAmount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-gray-100 pt-4 text-sm">
            <span className="font-semibold text-gray-900">{translateUi("Total")}</span>
            <span className="text-xl font-bold text-gray-950">{formatMoney(orderGrandTotal)}</span>
          </div>
        </div>
      </div>
    </aside>
  )

  const renderItemChoiceSheet = () => {
    if (!choiceItem) return null

    const itemImage = resolvePublicMenuImage(choiceItem.imageUrl)
    const itemDescription = getItemDescription(choiceItem)
    const itemIngredients = getItemIngredients(choiceItem)
    const dietaryTags = Array.isArray(choiceItem.dietaryTags) ? choiceItem.dietaryTags : []
    const existingChoiceQty = preOrderItems
      .filter((item) => item.menuItemDocumentId === choiceItem.documentId)
      .reduce((sum, item) => sum + item.quantity, 0)
    const editingExistingLine = editingCartLineKey != null
    const quantityTitle = editingExistingLine ? translateUi("Edit quantity") : translateUi("Add pieces")
    const quantityHint = editingExistingLine
      ? translateUi("This updates the selected cart line.")
      : existingChoiceQty > 0
        ? translateUi("{{value0}} already in cart. These pieces will be added separately.", { value0: existingChoiceQty })
        : translateUi("Set extras separately for each piece.")
    const confirmLabel = editingExistingLine
      ? translateUi("Save changes")
      : choiceQuantity > 1
        ? translateUi("Add {{value0}} items", { value0: choiceQuantity })
        : existingChoiceQty > 0
          ? translateUi("Add 1 more")
          : t('publicBooking.menu.add')

    return (
      <FullWidthBottomSheet
        open={!!choiceItem}
        onClose={closeChoiceSheet}
        contentClassName="lg:h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-2rem)] lg:self-center lg:rounded-[28px]"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-4 pt-4">
            <div className="min-w-0">
              <p className="text-xl font-semibold leading-tight text-gray-950">{choiceItem.name}</p>
              <p className="mt-1 text-sm font-semibold text-gray-500">{formatMoney(getItemBasePrice(choiceItem))}</p>
            </div>
            <button
              type="button"
              onClick={closeChoiceSheet}
              className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              aria-label={translateUi("Close item details")}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
            {itemImage && (
              <div className="mb-5 overflow-hidden rounded-2xl bg-gray-100">
                <img src={itemImage} alt="" className="aspect-[16/10] w-full object-cover" />
              </div>
            )}

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-3">
                <div>
                  <p className="text-sm font-semibold text-gray-950">{quantityTitle}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{quantityHint}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resizeChoicePieces(choiceQuantity - 1)}
                    disabled={choiceQuantity <= 1}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-400 disabled:opacity-40"
                    aria-label={translateUi("Decrease quantity")}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold text-gray-950">{choiceQuantity}</span>
                  <button
                    type="button"
                    onClick={() => resizeChoicePieces(choiceQuantity + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700"
                    aria-label={translateUi("Increase quantity")}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {itemDescription && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{translateUi("Description")}</p>
                  <p className="mt-2 text-sm leading-6 text-gray-600">{itemDescription}</p>
                </div>
              )}

              {itemIngredients.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{translateUi("Ingredients")}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {itemIngredients.map((ingredient) => (
                      <span
                        key={ingredient}
                        className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-600"
                      >
                        {ingredient}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {dietaryTags.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">
                    {translateUi("Dietary and Allergy information")}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {dietaryTags.map((tag: any) => {
                      const Icon = DIETARY_ICON_MAP[tag.icon as string] ?? AlertTriangle
                      const color = tag.color || '#B7791F'
                      return (
                        <span
                          key={tag.documentId ?? tag.name}
                          className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700"
                        >
                          <Icon className="h-3.5 w-3.5" style={{ color }} aria-hidden="true" />
                          {translateUi(String(tag.name))}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}

              {choiceGroups.length > 0 && (
                <div className="space-y-3 pt-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{translateUi("Extras")}</p>
                  {visibleChoicePieces.map((pieceSelections, pieceIndex) => {
                    const expanded = expandedChoicePiece === pieceIndex
                    const selectedLabels = getSelectedOptionsFromChoiceState(pieceSelections).map(formatSelectedOptionLabel)
                    const pieceValid = isChoicePieceValid(pieceSelections)

                    return (
                      <section
                        key={pieceIndex}
                        id={`choice-piece-${pieceIndex}`}
                        className="scroll-mt-3 rounded-2xl border border-gray-200 bg-white shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => toggleChoicePiece(pieceIndex, expanded)}
                          className="sticky top-0 z-10 flex w-full items-center justify-between gap-3 rounded-2xl bg-white p-3 text-left"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-gray-950">{translateUi("Extras for item")}{" "}{pieceIndex + 1}</span>
                            <span className={`mt-0.5 block truncate text-xs ${pieceValid ? 'text-gray-500' : 'text-amber-700'}`}>
                              {selectedLabels.length > 0
                                ? selectedLabels.join(', ')
                                : pieceValid
                                  ? translateUi("No extras selected")
                                  : translateUi("Required extras missing")}
                            </span>
                          </span>
                          <ChevronRight className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                        </button>

                        {expanded && (
                          <div className="space-y-3 border-t border-gray-100 p-3">
                            {choiceGroups.map((group) => (
                              <div key={group.id}>
                                <div className="mb-2 flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-semibold text-gray-950">{group.label}</p>
                                    <p className="mt-0.5 text-xs text-gray-500">
                                      {group.required ? translateUi("Choose one option") : translateUi("Pick any extras you like")}
                                    </p>
                                  </div>
                                  {group.required ? (
                                    <span className="rounded-full bg-gray-900 px-2.5 py-1 text-[11px] font-semibold text-white">{translateUi("Required")}</span>
                                  ) : (
                                    <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500">{translateUi("Optional")}</span>
                                  )}
                                </div>

                                <div className="grid gap-2">
                                  {group.options.map((option) => {
                                    const selected = pieceSelections[group.id]
                                    const checked = group.required
                                      ? selected === option.name
                                      : Array.isArray(selected) && selected.includes(option.name)
                                    const priceDelta = Number(option.priceDelta ?? 0) || 0

                                    return (
                                      <button
                                        key={option.name}
                                        type="button"
                                        role={group.required ? 'radio' : 'checkbox'}
                                        aria-checked={checked}
                                        onClick={() => updateChoicePieceSelection(pieceIndex, group, option.name, checked)}
                                        className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-all ${
                                          checked
                                            ? 'border-gray-950 bg-gray-950 text-white shadow-md shadow-gray-900/10'
                                            : 'border-gray-200 bg-gray-50 text-gray-900 hover:border-gray-300 hover:bg-white'
                                        }`}
                                      >
                                        <span
                                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors ${
                                            checked
                                              ? 'border-white/25 bg-white text-gray-950'
                                              : 'border-gray-200 bg-white text-transparent'
                                          }`}
                                        >
                                          <Check className="h-4 w-4" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate text-sm font-semibold">{option.name}</span>
                                          {priceDelta !== 0 && (
                                            <span className={`mt-0.5 block text-xs ${checked ? 'text-white/70' : 'text-gray-500'}`}>
                                              {priceDelta > 0 ? '+' : ''}{formatMoney(priceDelta)}
                                            </span>
                                          )}
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 border-t border-gray-100 bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-gray-500">{translateUi("Total")}</span>
              <span className="text-lg font-semibold text-gray-950">{formatMoney(choiceTotalPrice)}</span>
            </div>
            <Button type="button" className="w-full" disabled={!choicePickerValid} onClick={confirmChoiceItem}>
              <Plus className="mr-1.5 h-4 w-4" />
              {confirmLabel}
            </Button>
          </div>
        </div>
      </FullWidthBottomSheet>
    )
  }

  const renderMenuGrid = ({ showOrderButton = true }: { showOrderButton?: boolean } = {}) => {
    const activeMenuCategoryId = menuCategoryId ?? menuCategories[0]?.documentId ?? null

    return (
    <div className="relative min-w-0 max-w-full">
      {(showOrderButton || menuCategories.length > 0) && (
        <div className="sticky top-0 z-30 mb-3 max-w-full border-b border-gray-100 bg-white/95 px-3 pb-3 pt-3 backdrop-blur">
          {showOrderButton && (
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{translateUi("Menu")}</p>
              {renderOrderSummaryButton(true)}
            </div>
          )}
          {menuCategories.length > 0 && (
            <div className="min-w-0 max-w-full overflow-hidden">
              <div className="flex w-full max-w-full gap-2 overflow-x-auto overscroll-x-contain whitespace-nowrap pb-0.5 scrollbar-hide">
              {menuCategories.map((cat: any) => {
                const categoryImage = resolvePublicMenuImage(cat.imageUrl)
                return (
                  <button
                    key={cat.documentId}
                    type="button"
                    onClick={() => selectMenuCategory(cat.documentId)}
                    className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                      activeMenuCategoryId === cat.documentId
                        ? 'bg-gray-900 text-white border-gray-900'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'
                    }`}
                  >
                    {categoryImage && (
                      <img src={categoryImage} alt="" className="h-5 w-5 rounded-full object-cover" />
                    )}
                    {cat.name}
                  </button>
                )
              })}
              </div>
            </div>
          )}
        </div>
      )}
      {menuLoading ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('publicBooking.loadingMenu')}</p>
      ) : menuItems.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">{t('publicBooking.noMenuItems')}</p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 overflow-x-hidden px-3 pb-3 lg:grid-cols-2">
          {menuItems
            .filter((item: any) => !activeMenuCategoryId || item.category?.documentId === activeMenuCategoryId)
            .map((item: any) => {
              const choiceGroupsForItem = getChoiceGroups(item)
              const hasChoices = choiceGroupsForItem.length > 0
              const matchingLines = preOrderItems.filter((i) => i.menuItemDocumentId === item.documentId)
              const totalQty = item.soldByWeight === true
                ? matchingLines.reduce((sum, line) => sum + Number(line.weightGrams ?? 0), 0)
                : matchingLines.reduce((sum, line) => sum + line.quantity, 0)
              const itemImage = resolvePublicMenuImage(item.imageUrl)
              const itemDescription = getItemDescription(item)
              return (
                <div
                  key={item.documentId}
                  className={`flex min-h-0 overflow-hidden rounded-xl border transition-colors ${
                    totalQty > 0 ? 'border-gray-900 bg-gray-50' : 'border-gray-200'
                  }`}
                >
                  {itemImage && (
                    <button
                      type="button"
                      onClick={() => openMenuItemDetails(item)}
                      className="group relative aspect-square w-[104px] shrink-0 overflow-hidden bg-gray-100 text-left sm:w-32"
                      aria-label={translateUi("View {{value0}}", { value0: item.name })}
                    >
                      <img src={itemImage} alt="" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                      <span className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10" />
                      <span className="absolute right-2 top-2 grid h-8 w-8 scale-95 place-items-center rounded-full bg-white/95 text-gray-900 opacity-0 shadow-md ring-1 ring-black/5 transition group-hover:scale-100 group-hover:opacity-100">
                        <Plus className="h-4 w-4" />
                      </span>
                    </button>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col p-3">
                    <p className="mb-0.5 line-clamp-2 text-sm font-semibold leading-tight text-gray-900">
                      {item.name}
                    </p>
                    {itemDescription && (
                      <p className="mb-1.5 line-clamp-2 text-xs leading-5 text-gray-500">
                        {itemDescription}
                      </p>
                    )}
                    <p className="mb-2 text-xs font-semibold text-gray-500">{formatMoney(getItemBasePrice(item))}{item.soldByWeight === true ? '/kg' : ''}</p>
                    {hasChoices && (
                      <p className="text-[11px] text-gray-500 mb-3">
                        {choiceGroupsForItem.some((group) => group.required)
                          ? translateUi("Choose {{value0}} option{{value1}}", { value0: choiceGroupsForItem.filter((group) => group.required).length, value1: choiceGroupsForItem.filter((group) => group.required).length === 1 ? '' : 's' })
                          : translateUi("Options available")}
                      </p>
                    )}
                    <div className="mt-auto flex items-center gap-2">
                    {totalQty > 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const target = matchingLines[matchingLines.length - 1]
                            if (target) adjustCartLineQty(target.cartItemKey ?? target.menuItemDocumentId, -1)
                          }}
                          className="h-7 w-7 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 transition-colors"
                        >
                          <Minus className="h-3 w-3 text-gray-600" />
                        </button>
                        <span className="text-sm font-bold text-gray-900 min-w-[1.25rem] text-center">
                          {item.soldByWeight === true ? (totalQty % 1000 === 0 ? `${totalQty / 1000} kg` : `${totalQty} g`) : totalQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            startAddMenuItem(item)
                          }}
                          className="h-7 w-7 rounded-full bg-gray-900 flex items-center justify-center"
                        >
                          <Plus className="h-3 w-3 text-white" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          startAddMenuItem(item)
                        }}
                        className="flex items-center gap-1 rounded-full border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:border-gray-400"
                      >
                        <Plus className="h-3 w-3" /> {t('publicBooking.menu.add')}
                      </button>
                    )}
                    </div>
                  </div>
                </div>
              )
            })}
        </div>
      )}
      {renderOrderSummaryModal()}
      {renderItemChoiceSheet()}
    </div>
    )
  }

  // ── Contact form (shared) ──────────────────────────────────────────────────

  const renderContactForm = ({
    summaryLine,
    submitLabel,
    onBack,
    showDeliveryFields = false,
    contained = false,
  }: {
    summaryLine: React.ReactNode
    submitLabel: string
    onBack: () => void
    showDeliveryFields?: boolean
    contained?: boolean
  }) => (
      <form
        onSubmit={form.handleSubmit(onSubmit as any)}
        className={contained ? 'flex min-h-0 flex-1 flex-col' : 'space-y-4'}
      >
        <div className={contained ? 'min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 pb-3' : 'space-y-4'}>
        {summaryLine}
        <Input
          label={t('publicBooking.form.nameLabel')}
          placeholder={t('publicBooking.form.namePlaceholder')}
          error={form.formState.errors.name?.message}
          className={PUBLIC_INPUT_CLASS}
          {...form.register('name')}
        />
        <Input
          label={t('publicBooking.form.phoneLabel')}
          type="tel"
          placeholder={t('publicBooking.form.phonePlaceholder')}
          error={form.formState.errors.phone?.message}
          className={PUBLIC_INPUT_CLASS}
          {...form.register('phone')}
        />
        {showEmail && (
          <Input
            label={requireEmail ? t('publicBooking.form.emailLabelRequired') : t('publicBooking.form.emailLabel')}
            type="email"
            placeholder={t('publicBooking.form.emailPlaceholder')}
            error={(form.formState.errors as any).email?.message}
            className={PUBLIC_INPUT_CLASS}
            {...form.register('email')}
          />
        )}
        {showDeliveryFields && collectionFulfillment === 'delivery' && (
          <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4">
            <Input
              label={t('publicBooking.form.deliveryAddressLabel')}
              placeholder={t('publicBooking.form.deliveryAddressPlaceholder')}
              error={(form.formState.errors as any).deliveryAddress?.message}
              className={PUBLIC_INPUT_CLASS}
              {...form.register('deliveryAddress', {
                onChange: () => {
                  setLocationError(null)
                  setDeliveryCoords(null)
                  setDeliveryBillingAddress(undefined)
                  setDeliveryQuote(null)
                  form.clearErrors('deliveryAddress')
                },
              })}
            />
            <div className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-700">
              {t('publicBooking.form.deliveryAgentNote')}
            </div>
            <div className="space-y-2">
              {deliveryFlatFee > 0 ? (
                <p className="text-xs text-gray-600">
                  {t('publicBooking.collectionConfirmation.deliveryFee')}: {formatMoney(deliveryFlatFee)}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={useCurrentLocation}
                  loading={locationLoading}
                >
                  <LocateFixed className="mr-1.5 h-4 w-4" />
                  {t('publicBooking.form.useGps')}
                </Button>
                <Button type="button" variant="ghost" onClick={openDeliveryMap}>
                  <MapPin className="mr-1.5 h-4 w-4" />
                  {translateUi("Choose on map")}</Button>
              </div>
              {locationError ? (
                <p className="text-xs text-red-600">{locationError}</p>
              ) : deliveryQuoteLoading ? (
                <p className="text-xs text-gray-500">{t('publicBooking.form.deliveryQuoteLoading')}</p>
              ) : deliveryQuote ? (
                <p className="text-xs text-gray-600">
                  {t('publicBooking.form.deliveryQuote', {
                    distance: deliveryQuote.distanceKm.toFixed(2),
                    fee: formatMoney(deliveryQuote.deliveryFee),
                  })}
                </p>
              ) : (
                <p className="text-xs text-gray-500">
                  {t('publicBooking.form.gpsHint')}
                </p>
              )}
            </div>
            <FullWidthBottomSheet
              open={deliveryMapOpen}
              onClose={() => setDeliveryMapOpen(false)}
            >
                <div className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
                  <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-gray-900">{translateUi("Confirm delivery location")}</h3>
                      <p className="text-xs text-gray-500">{translateUi("Search, drag the pin, or tap the map.")}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeliveryMapOpen(false)}
                      className="rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="mb-3 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={useCurrentLocation}
                      loading={locationLoading}
                      className="w-full justify-center border border-gray-200 bg-white text-gray-800 hover:border-[var(--color-accent-amber)] hover:bg-[var(--color-accent-amber-dim)]"
                    >
                      <LocateFixed className="mr-1.5 h-4 w-4" />
                      {t('publicBooking.form.useGps')}
                    </Button>
                    {locationError ? (
                      <p className="mt-2 text-xs text-red-600">{locationError}</p>
                    ) : null}
                  </div>
                  <div className="min-h-0 flex-1">
                    <GoogleLocationPicker
                      value={deliveryMapDraft}
                      onChange={(location) => {
                        setDeliveryMapDraft(location)
                        setDeliveryMapResolving(false)
                      }}
                      onSettlingChange={setDeliveryMapResolving}
                      searchPlaceholder="Search your delivery address"
                      mapClassName="h-full min-h-[360px]"
                    />
                  </div>
                  <div className="mt-4 flex shrink-0 justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={() => setDeliveryMapOpen(false)}>
                      {translateUi("Cancel")}</Button>
                    <Button
                      type="button"
                      onClick={confirmDeliveryMapLocation}
                      disabled={!deliveryMapDraft || deliveryMapResolving}
                    >
                      {deliveryMapResolving ? translateUi("Finding address...") : translateUi("Use this location")}
                    </Button>
                  </div>
                </div>
            </FullWidthBottomSheet>
          </div>
        )}
        {effectiveMode === 'collection' && collectionStep === 4 && preOrderItems.length > 0 && renderCouponBox()}
        {effectiveMode === 'collection' && (onlinePaymentsAvailable || hasWeightedItems) && (
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="mb-3 text-sm font-semibold text-gray-900">{translateUi("Payment")}</p>
            {hasWeightedItems && (
              <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {translateUi("The amount shown for weighed items is an estimate. The restaurant will confirm the final price after weighing, and payment is due at collection.")}</p>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {payOnArrivalAvailable && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={paymentMethod === 'pay_on_arrival'}
                  onClick={() => setPaymentMethod('pay_on_arrival')}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                    paymentMethod === 'pay_on_arrival'
                      ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)] shadow-sm ring-1 ring-[var(--color-accent-amber)]'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                    paymentMethod === 'pay_on_arrival'
                      ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                      : 'bg-gray-100 text-gray-700'
                  }`}>
                    <Wallet className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-gray-900">{translateUi("Pay on arrival")}</span>
                    <span className="block text-xs text-gray-500">{translateUi("Settle at the restaurant")}</span>
                  </span>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                    paymentMethod === 'pay_on_arrival'
                      ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber)] text-[#1a1714]'
                      : 'border-gray-200 text-transparent'
                  }`}>
                    <Check className="h-3 w-3" />
                  </span>
                </button>
              )}
              {!hasWeightedItems && <button
                type="button"
                role="radio"
                aria-checked={paymentMethod === 'card'}
                onClick={() => setPaymentMethod('card')}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                  paymentMethod === 'card'
                    ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)] shadow-sm ring-1 ring-[var(--color-accent-amber)]'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                  paymentMethod === 'card'
                    ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                    : 'bg-gray-900 text-white'
                }`}>
                  <CreditCard className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900">{translateUi("Pay by card")}</span>
                  <span className="block text-xs text-gray-500">{translateUi("Secure")}{" "}{onlinePaymentProviderName} {" "}{translateUi("checkout")}</span>
                </span>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                  paymentMethod === 'card'
                    ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber)] text-[#1a1714]'
                    : 'border-gray-200 text-transparent'
                }`}>
                  <Check className="h-3 w-3" />
                </span>
              </button>}
            </div>
            {paymentMethod === 'card' && (
              <p className="mt-3 rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">
                {translateUi("After submitting, secure")}{" "}{onlinePaymentProviderName} {" "}{translateUi("checkout will open here to complete the payment.")}</p>
            )}
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('publicBooking.form.messageLabel')}
          </label>
          <textarea
            rows={3}
            placeholder={t('publicBooking.form.messagePlaceholder')}
            className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400 resize-none"
            {...form.register('message')}
          />
        </div>

        {questions.map((q) => (
          <div key={q.id}>
            {q.type === 'text' ? (
              <Input
                label={`${q.label}${q.required ? ' *' : ''}`}
                placeholder={t('publicBooking.form.yourAnswer')}
                error={(form.formState.errors as any)[`q_${q.id}`]?.message}
                className={PUBLIC_INPUT_CLASS}
                {...form.register(`q_${q.id}` as any)}
              />
            ) : (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {q.label}
                  {q.required ? ' *' : ''}
                </label>
                <select
                  className="w-full h-10 px-3 text-sm rounded-xl border border-gray-200 text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400"
                  {...form.register(`q_${q.id}` as any)}
                >
                  <option value="">{t('publicBooking.form.selectOption')}</option>
                  {(q.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {(form.formState.errors as any)[`q_${q.id}`]?.message && (
                  <p className="mt-1 text-xs text-red-500">
                    {(form.formState.errors as any)[`q_${q.id}`]?.message}
                  </p>
                )}
              </div>
            )}
          </div>
        ))}

        {hasTerms && (
          <div>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900/20"
                {...form.register('acceptedTerms')}
              />
              <span className="text-sm text-gray-700">
                {t('publicBooking.form.termsAccept')}{' '}
                <button
                  type="button"
                  onClick={() => setTermsExpanded((v) => !v)}
                  className="underline text-gray-900 hover:text-gray-600"
                >
                  {t('publicBooking.form.termsLink')}
                </button>
              </span>
            </label>
            {termsExpanded && (
              <div className="mt-2 p-3 rounded-xl bg-gray-50 border border-gray-100 text-xs text-gray-600 whitespace-pre-wrap max-h-40 overflow-y-auto">
                {config?.termsAndConditions}
              </div>
            )}
            {(form.formState.errors as any).acceptedTerms && (
              <p className="mt-1 text-xs text-red-500">
                {(form.formState.errors as any).acceptedTerms?.message}
              </p>
            )}
          </div>
        )}

        {form.formState.errors.root && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            {form.formState.errors.root.message}
          </div>
        )}
        </div>

        <div className={contained ? '-mx-3 flex shrink-0 gap-3 border-t border-gray-100 bg-white px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 xl:-mx-14 xl:px-14' : 'flex gap-3 pt-2'}>
          <Button type="button" variant="ghost" className="flex-1" onClick={onBack}>
            <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
          </Button>
          <Button
            type="submit"
            className="flex-1 border border-gray-950 bg-gray-950 text-white shadow-lg shadow-gray-950/15 hover:bg-gray-800 disabled:bg-gray-400 disabled:text-white"
            loading={createPublicRequest.isPending}
          >
            {submitLabel} <Check className="h-4 w-4 ml-1" />
          </Button>
        </div>
      </form>
  )

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (loadingRestaurant) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-2 w-2 rounded-full bg-gray-300 animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    )
  }

  // ── Not found ───────────────────────────────────────────────────────────────

  if (!restaurant) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-sm px-4">
          <AlertCircle className="h-10 w-10 text-gray-400 mx-auto mb-3" />
          <h1 className="text-lg font-semibold text-gray-900 mb-1">{t('publicBooking.notFound.title')}</h1>
          <p className="text-sm text-gray-500">
            {t('publicBooking.notFound.description')}
          </p>
        </div>
      </div>
    )
  }

  if (!config || config.enabled !== true || (!allowReservations && !allowCollectionOrders)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-sm px-4">
          <AlertCircle className="h-10 w-10 text-gray-400 mx-auto mb-3" />
          <h1 className="text-lg font-semibold text-gray-900 mb-1">{t('publicBooking.unavailable.title')}</h1>
          <p
            className="text-sm text-gray-500"
            dangerouslySetInnerHTML={{
              __html: t('publicBooking.unavailable.description', { name: restaurant.name }),
            }}
          />
        </div>
      </div>
    )
  }

  const address = restaurant.address
  const addressLine = [address?.address1, address?.city, address?.country]
    .filter(Boolean)
    .join(', ')
  const orderSubtotal = preOrderItems.reduce((sum, item) => sum + getCartLineTotal(item), 0)
  const orderDeliveryFee =
    collectionFulfillment === 'delivery'
      ? Number(persistedOrder?.deliveryFee ?? deliveryQuote?.deliveryFee ?? deliveryFlatFee)
      : 0
  const orderDeliveryDistanceKm =
    collectionFulfillment === 'delivery'
      ? Number(persistedOrder?.deliveryDistanceKm ?? deliveryQuote?.distanceKm ?? 0)
      : 0
  const orderDiscountAmount = Math.max(0, Number(persistedOrder?.discountAmount ?? couponPreview?.discountAmount ?? 0) || 0)
  const orderDiscountCode = persistedOrder?.discountCode ?? couponPreview?.code ?? null
  const orderGrandTotal = Math.max(0, orderSubtotal + orderDeliveryFee - orderDiscountAmount)
  const visiblePaymentMethod = persistedOrder?.paymentMethod ?? paymentMethod
  const visiblePaymentStatus = persistedOrder?.paymentStatus ?? (visiblePaymentMethod === 'card' ? 'pending' : 'unpaid')
  const paymentStatusLabel =
    visiblePaymentStatus === 'paid'
      ? 'Paid'
      : visiblePaymentStatus === 'pending'
        ? 'Payment pending'
        : visiblePaymentStatus === 'failed'
          ? 'Payment failed'
          : visiblePaymentStatus === 'refunded'
            ? 'Refunded'
            : visiblePaymentMethod === 'card'
              ? 'Card not paid'
              : 'Pay on arrival'
  const countdownRemainingMs =
    collectionOrderStatus === 'approved' && estimatedReadyAt
      ? Math.max(0, new Date(estimatedReadyAt).getTime() - countdownNow)
      : null
  const estimatedReadyDate = estimatedReadyAt ? new Date(estimatedReadyAt) : null
  const estimatedReadyAtLabel =
    estimatedReadyDate && Number.isFinite(estimatedReadyDate.getTime())
      ? format(estimatedReadyDate, 'EEE, MMM d HH:mm')
      : null
  const estimatedReadyText =
    estimatedReadyMinutes != null
      ? t('publicBooking.collectionConfirmation.estimatedReady', { minutes: estimatedReadyMinutes })
      : estimatedReadyAtLabel
        ? t('publicBooking.collectionConfirmation.estimatedReadyAt', { time: estimatedReadyAtLabel })
        : null
  const countdownComplete = countdownRemainingMs != null && countdownRemainingMs <= 0
  const postCountdownStatus =
    countdownComplete && collectionFulfillment === 'delivery'
      ? 'in_delivery'
      : countdownComplete
        ? 'arrived'
        : null
  const effectiveCollectionStatus =
    collectionOrderStatus === 'approved' && postCountdownStatus ? postCountdownStatus : collectionOrderStatus
  const stageIndex =
    effectiveCollectionStatus === 'request'
      ? 0
      : effectiveCollectionStatus === 'approved'
        ? 1
        : effectiveCollectionStatus === 'arrived' || effectiveCollectionStatus === 'in_delivery'
          ? 2
          : effectiveCollectionStatus === 'left'
            ? 3
            : -1

  // ── Confirmation ────────────────────────────────────────────────────────────

  if (confirmed) {
    if (effectiveMode === 'collection') {
      const isWaiting = effectiveCollectionStatus === 'request'
      const isDeclined = effectiveCollectionStatus === 'canceled'
      const restaurantPhone = restaurant.phone?.trim()
      const stageLabels = [
        t('publicBooking.collectionConfirmation.stages.requestSent'),
        t('publicBooking.collectionConfirmation.stages.accepted'),
        collectionFulfillment === 'delivery'
          ? t('publicBooking.collectionConfirmation.stages.onTheWay')
          : t('publicBooking.collectionConfirmation.stages.ready'),
        collectionFulfillment === 'delivery'
          ? t('publicBooking.collectionConfirmation.stages.delivered')
          : t('publicBooking.collectionConfirmation.stages.collected'),
      ]
      let statusBadge = t('publicBooking.collectionConfirmation.badges.pending')
      let statusTitle = t('publicBooking.collectionConfirmation.titles.waiting', { name: restaurant.name })
      let statusDescription = t('publicBooking.collectionConfirmation.descriptions.waiting')
      let statusIcon = <Loader2 className="h-8 w-8 text-amber-600 animate-spin" />
      let statusIconBg = 'bg-amber-100'

      if (effectiveCollectionStatus === 'approved') {
        statusBadge = t('publicBooking.collectionConfirmation.badges.preparing')
        statusTitle = t('publicBooking.collectionConfirmation.titles.accepted')
        statusDescription =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.descriptions.acceptedDelivery')
            : t('publicBooking.collectionConfirmation.descriptions.acceptedPickup')
        statusIcon = <Timer className="h-8 w-8 text-amber-600" />
      } else if (effectiveCollectionStatus === 'arrived') {
        statusBadge =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.badges.leavingNow')
            : t('publicBooking.collectionConfirmation.badges.readyForPickup')
        statusTitle =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.titles.dispatching')
            : t('publicBooking.collectionConfirmation.titles.ready')
        statusDescription =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.descriptions.dispatching')
            : t('publicBooking.collectionConfirmation.descriptions.ready')
        statusIcon =
          collectionFulfillment === 'delivery' ? (
            <Bike className="h-8 w-8 text-blue-600" />
          ) : (
            <Package className="h-8 w-8 text-blue-600" />
          )
        statusIconBg = 'bg-blue-100'
      } else if (effectiveCollectionStatus === 'in_delivery') {
        statusBadge = t('publicBooking.collectionConfirmation.badges.onItsWay')
        statusTitle = t('publicBooking.collectionConfirmation.titles.onTheWay')
        statusDescription = t('publicBooking.collectionConfirmation.descriptions.onTheWay')
        statusIcon = <Bike className="h-8 w-8 text-blue-600" />
        statusIconBg = 'bg-blue-100'
      } else if (effectiveCollectionStatus === 'left') {
        statusBadge = t('publicBooking.collectionConfirmation.badges.completed')
        statusTitle =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.titles.delivered')
            : t('publicBooking.collectionConfirmation.titles.collected')
        statusDescription =
          collectionFulfillment === 'delivery'
            ? t('publicBooking.collectionConfirmation.descriptions.delivered')
            : t('publicBooking.collectionConfirmation.descriptions.collected')
        statusIcon = <Check className="h-8 w-8 text-green-600" />
        statusIconBg = 'bg-green-100'
      } else if (effectiveCollectionStatus === 'canceled') {
        statusBadge = t('publicBooking.collectionConfirmation.badges.canceled')
        statusTitle = t('publicBooking.collectionConfirmation.titles.canceled')
        statusDescription = t('publicBooking.collectionConfirmation.descriptions.canceled', { name: restaurant.name })
        statusIcon = <XCircle className="h-8 w-8 text-red-600" />
        statusIconBg = 'bg-red-100'
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
          <div className="max-w-xl w-full bg-white rounded-3xl shadow-sm border border-gray-100 p-8">
            <div className={`flex h-16 w-16 items-center justify-center rounded-full mx-auto mb-4 ${statusIconBg}`}>
              {statusIcon}
            </div>
            <div className="text-center">
              <div className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-gray-600">
                {statusBadge}
              </div>
              <h1 className="text-3xl font-bold text-gray-900 mt-4 mb-2">{statusTitle}</h1>
              <p className="text-gray-600 text-base leading-7 max-w-lg mx-auto">{statusDescription}</p>
            </div>

            {!isDeclined && (
              <>
                <div className="grid grid-cols-4 gap-3 mt-8 mb-6">
                  {stageLabels.map((label, index) => {
                    const active = stageIndex >= index
                    const current = stageIndex === index
                    return (
                      <div key={label} className="flex flex-col items-center gap-2 text-center">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold ${
                            active
                              ? current
                                ? 'border-gray-900 bg-gray-900 text-white'
                                : 'border-green-200 bg-green-50 text-green-700'
                              : 'border-gray-200 bg-white text-gray-400'
                          }`}
                        >
                          {index + 1}
                        </div>
                        <span className={`text-xs font-medium ${active ? 'text-gray-800' : 'text-gray-400'}`}>
                          {label}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {countdownRemainingMs != null && countdownRemainingMs > 0 ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 mb-6">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
                          {t('publicBooking.collectionConfirmation.liveCountdown')}
                        </p>
                        <p className="text-sm text-amber-800 mt-1">
                          {estimatedReadyText}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-4xl font-bold tabular-nums text-amber-900">
                          {formatCountdown(countdownRemainingMs)}
                        </p>
                        <p className="text-xs text-amber-700 mt-1">{t('publicBooking.collectionConfirmation.untilNextStage')}</p>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="bg-gray-50 rounded-2xl p-5 text-sm text-gray-600 mb-5 space-y-3">
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">{t('publicBooking.collectionConfirmation.date')}</span>
                    <span className="font-medium text-gray-900">{format(new Date(date), 'EEEE, MMMM d, yyyy')}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">
                      {collectionFulfillment === 'delivery'
                        ? t('publicBooking.collectionConfirmation.deliveryTime')
                        : t('publicBooking.collectionConfirmation.collectionTime')}
                    </span>
                    <span className="font-medium text-gray-900">
                      {collectionAsap ? t('publicBooking.summary.asapWithTime', { time }) : time}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">{t('publicBooking.collectionConfirmation.method')}</span>
                    <span className="font-medium text-gray-900">
                      {collectionFulfillment === 'delivery'
                        ? t('publicBooking.fulfillment.delivery')
                        : t('publicBooking.fulfillment.collection')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">{translateUi("Payment")}</span>
                    <span className={`font-medium ${
                      visiblePaymentStatus === 'paid'
                        ? 'text-green-700'
                        : visiblePaymentStatus === 'failed'
                          ? 'text-red-700'
                          : 'text-gray-900'
                    }`}>
                      {paymentStatusLabel}
                    </span>
                  </div>
                  {confirmationId && (
                    <div className="flex justify-between gap-4 border-t border-gray-200 pt-3">
                      <span className="text-gray-500">{t('publicBooking.collectionConfirmation.ref')}</span>
                      <span className="font-mono text-sm text-gray-700">
                        {confirmationId.slice(-8).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                {preOrderItems.length > 0 && (
                  <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5 text-left">
                    <div className="flex items-end justify-between gap-4 pb-4 border-b border-gray-100">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">
                          {t('publicBooking.collectionConfirmation.orderSummary')}
                        </p>
                        <p className="text-sm text-gray-500 mt-1">
                          {t('publicBooking.collectionConfirmation.itemLines', { count: preOrderItems.length })}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs uppercase tracking-[0.18em] text-gray-500">{t('publicBooking.collectionConfirmation.total')}</p>
                        <p className="text-3xl font-bold text-gray-900">{formatMoney(orderGrandTotal)}</p>
                      </div>
                    </div>

                    {preOrderItems.some((item) => item.weightGrams != null) && (
                      <p className="border-b border-gray-100 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {translateUi("Estimated total. The restaurant confirms the final price after weighing; pay at collection.")}</p>
                    )}

                    <div className="divide-y divide-gray-100">
                      {preOrderItems.map((item) => (
                        <div key={item.cartItemKey ?? item.menuItemDocumentId} className="grid grid-cols-[64px_1fr_auto] gap-4 py-4 items-center">
                          <div className="rounded-2xl bg-gray-100 px-3 py-3 text-center">
                            <span className="block text-xl font-bold text-gray-900">{formatCartQuantity(item)}</span>
                            <span className="block text-[11px] uppercase tracking-[0.18em] text-gray-500">{t('publicBooking.collectionConfirmation.qty')}</span>
                          </div>
                          <div>
                            <p className="text-lg font-semibold text-gray-900">{item.name}</p>
                            {(item.selectedOptions?.length ?? 0) > 0 && (
                              <p className="text-sm text-gray-500 mt-1">
                                {item.selectedOptions!.map(formatSelectedOptionLabel).join(', ')}
                              </p>
                            )}
                            {item.notes?.trim() && (
                              <p className="text-sm text-amber-700 mt-1">{item.notes.trim()}</p>
                            )}
                            <p className="text-sm text-gray-500 mt-1">{formatMoney(getDisplayBasePrice(item))}{item.weightGrams != null ? '/kg' : ` ${t('publicBooking.collectionConfirmation.each')}`}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-2xl font-semibold text-gray-900">
                              {formatMoney(getCartLineTotal(item))}
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                              {item.weightGrams != null ? `${formatCartQuantity(item)} × ${formatMoney(getDisplayBasePrice(item))}/kg` : `${item.quantity} x ${formatMoney(getDisplayBasePrice(item))}`}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {orderDeliveryFee > 0 && (
                      <div className="space-y-2 border-t border-gray-200 pt-4 mt-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm text-gray-500">
                            {t('publicBooking.collectionConfirmation.deliveryFee')}
                            {orderDeliveryDistanceKm > 0 ? ` (${orderDeliveryDistanceKm.toFixed(2)} km)` : ''}
                          </span>
                          <span className="text-lg font-semibold text-gray-900">{formatMoney(orderDeliveryFee)}</span>
                        </div>
                      </div>
                    )}

                    {orderDiscountAmount > 0 && (
                      <div className="space-y-2 border-t border-gray-200 pt-4 mt-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm text-green-700">
                            {translateUi("Discount")}{orderDiscountCode ? ` (${orderDiscountCode})` : ''}
                          </span>
                          <span className="text-lg font-semibold text-green-700">-{formatMoney(orderDiscountAmount)}</span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-gray-200 pt-4 mt-1">
                      <span className="text-sm font-semibold uppercase tracking-[0.18em] text-gray-500">{t('publicBooking.collectionConfirmation.grandTotal')}</span>
                      <span className="text-3xl font-bold text-gray-900">{formatMoney(orderGrandTotal)}</span>
                    </div>
                  </div>
                )}

                {collectionFulfillment === 'delivery' && form.getValues('deliveryAddress') && (
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 p-5 mb-5 text-left">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-500">{t('publicBooking.collectionConfirmation.deliveryAddress')}</p>
                    <p className="mt-2 font-medium text-gray-800">{form.getValues('deliveryAddress')}</p>
                  </div>
                )}

                {getShareableOrderUrl(persistedOrder) && (
                  <div className="rounded-2xl border border-green-200 bg-green-50 p-5 mb-5 text-left">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-green-700">
                      {t('publicBooking.collectionConfirmation.statusLink')}
                    </p>
                    <p className="mt-2 text-sm text-green-800">
                      {t('publicBooking.collectionConfirmation.statusLinkDescription')}
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        readOnly
                        value={getShareableOrderUrl(persistedOrder) ?? ''}
                        className="min-w-0 flex-1 rounded-xl border border-green-200 bg-white px-3 py-2 text-sm text-gray-700"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          const url = getShareableOrderUrl(persistedOrder)
                          if (url) void navigator.clipboard?.writeText(url)
                        }}
                      >
                        {t('publicBooking.collectionConfirmation.copyLink')}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            <p className="text-sm text-gray-500 leading-6 mb-6">
              {restaurantPhone ? (
                (() => {
                  const html = t('publicBooking.collectionConfirmation.contactNoteWithPhone', {
                    name: restaurant.name,
                    phone: restaurantPhone,
                    interpolation: { escapeValue: false },
                  }).replace(
                    '<a>',
                    `<a href="tel:${restaurantPhone}" class="font-semibold text-gray-800 hover:text-gray-950 underline underline-offset-2">`,
                  )
                  return <span dangerouslySetInnerHTML={{ __html: html }} />
                })()
              ) : (
                t('publicBooking.collectionConfirmation.contactNote', { name: restaurant.name })
              )}
            </p>
            {false && (isWaiting ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 mx-auto mb-4">
                  <Loader2 className="h-8 w-8 text-amber-600 animate-spin" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">
                  {translateUi("Waiting for")}{" "}{restaurant.name}{translateUi("'s approval…")}</h1>
                <p className="text-gray-600 mb-6">
                  {translateUi("Hang tight — the restaurant will confirm your order in a moment.")}</p>
              </>
            ) : isDeclined ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 mx-auto mb-4">
                  <XCircle className="h-8 w-8 text-red-600" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">{translateUi("Order declined")}</h1>
                <p className="text-gray-600 mb-6">
                  {translateUi("Sorry,")}{" "}<strong>{restaurant.name}</strong> {" "}{translateUi("can't take this order right now. Please contact them directly if you'd like to try again.")}</p>
              </>
            ) : (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 mx-auto mb-4">
                  <Check className="h-8 w-8 text-green-600" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">{translateUi("Order accepted!")}</h1>
                {(estimatedReadyMinutes ?? 0) > 0 ? (
                  <div className="flex items-center justify-center gap-2 mb-3 text-amber-700 bg-amber-50 border border-amber-100 rounded-xl py-3 px-4">
                    <Timer className="h-5 w-5" />
                    <span className="font-semibold">
                      {translateUi("Ready in ~")}{estimatedReadyMinutes ?? 0} min
                    </span>
                  </div>
                ) : null}
                <p className="text-gray-600 mb-4">
                  {collectionFulfillment === 'delivery' ? (
                    <>
                      {translateUi("Your delivery order at")}{" "}<strong>{restaurant.name}</strong> {" "}{translateUi("has been accepted. The delivery agent will call you when they arrive.")}</>
                  ) : (
                    <>
                      {translateUi("Your collection order at")}{" "}<strong>{restaurant.name}</strong> {" "}{translateUi("is being prepared. We'll have it ready for you.")}</>
                  )}
                </p>
              </>
            ))}
            {false && (!isDeclined && (
              <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 mb-6 space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-500">{translateUi("Date")}</span>
                  <span className="font-medium">{format(new Date(date), 'EEEE, MMMM d, yyyy')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">{collectionFulfillment === 'delivery' ? translateUi("Delivery time") : translateUi("Collection time")}</span>
                  <span className="font-medium">{collectionAsap ? translateUi("ASAP ({{value0}})", { value0: time }) : time}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">{translateUi("Method")}</span>
                  <span className="font-medium">{collectionFulfillment === 'delivery' ? translateUi("Delivery") : translateUi("Collection")}</span>
                </div>
                {preOrderItems.length > 0 && (
                  <div className="pt-2 border-t border-gray-200 mt-1 space-y-0.5">
                    {preOrderItems.map((i) => (
                      <div key={i.cartItemKey ?? i.menuItemDocumentId} className="flex justify-between gap-3">
                        <span>
                          {formatCartQuantity(i)} {i.name}
                        </span>
                        <span className="text-gray-400 whitespace-nowrap">{formatMoney(getCartLineTotal(i))}</span>
                        {(i.selectedOptions?.length ?? 0) > 0 && (
                          <span className="text-xs text-gray-400">
                            {i.selectedOptions!.map(formatSelectedOptionLabel).join(', ')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {collectionFulfillment === 'delivery' && form.getValues('deliveryAddress') && (
                  <div className="pt-2 border-t border-gray-200 mt-1">
                    <span className="text-gray-500">{translateUi("Delivery address")}</span>
                    <p className="mt-1 font-medium text-gray-700">{form.getValues('deliveryAddress')}</p>
                  </div>
                )}
                {confirmationId && (
                  <div className="flex justify-between pt-1 border-t border-gray-200 mt-1">
                    <span className="text-gray-500">{translateUi("Ref #")}</span>
                    <span className="font-mono text-xs text-gray-600">
                      {confirmationId.slice(-8).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {false && (!isWaiting && (
              <p className="text-xs text-gray-400">
                {translateUi("Please contact")}{" "}{restaurant.name} {" "}{translateUi("if you need to modify or cancel your order.")}</p>
            ))}
          </div>
        </div>
      )
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="text-center max-w-md w-full bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 mx-auto mb-4">
            <Check className="h-8 w-8 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('publicBooking.reservationConfirmation.title')}</h1>
          <p
            className="text-gray-600 mb-4"
            dangerouslySetInnerHTML={{
              __html: t('publicBooking.reservationConfirmation.description', { name: restaurant.name }),
            }}
          />
          <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 mb-6 space-y-1">
            <div className="flex justify-between">
              <span className="text-gray-500">{t('publicBooking.reservationConfirmation.date')}</span>
              <span className="font-medium">{format(new Date(date), 'EEEE, MMMM d, yyyy')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{t('publicBooking.reservationConfirmation.time')}</span>
              <span className="font-medium">{time}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{t('publicBooking.reservationConfirmation.partySize')}</span>
              <span className="font-medium">
                {people} {people === 1 ? t('publicBooking.reservation.person') : t('publicBooking.reservation.people')}
              </span>
            </div>
            {confirmationId && (
              <div className="flex justify-between pt-1 border-t border-gray-200 mt-2">
                <span className="text-gray-500">{t('publicBooking.reservationConfirmation.ref')}</span>
                <span className="font-mono text-xs text-gray-600">
                  {confirmationId.slice(-8).toUpperCase()}
                </span>
              </div>
            )}
          </div>
          <p className="text-xs text-gray-400">
            {t('publicBooking.reservationConfirmation.contactNote', { name: restaurant.name })}
          </p>
        </div>
      </div>
    )
  }

  // ── Main layout ─────────────────────────────────────────────────────────────

  return (
    <div className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-white lg:flex-row">
      {weightItem && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={translateUi("Choose weight for {{value0}}", { value0: weightItem.name })}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{translateUi("Choose weight")}</h2>
                <p className="mt-1 text-sm text-gray-600">{weightItem.name} · {formatMoney(getItemBasePrice(weightItem))}/kg</p>
              </div>
              <button type="button" onClick={() => setWeightItem(null)} className="rounded-full p-2 text-gray-500 hover:bg-gray-100" aria-label={translateUi("Close weight picker")}><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-5 grid grid-cols-[1fr_auto] gap-3">
              <label className="text-sm font-medium text-gray-700">
                {translateUi("Amount")}<input
                  type="number"
                  min={weightUnit === 'kg' ? Math.max(1, Number(weightItem.minimumWeightGrams) || 1) / 1000 : Math.max(1, Number(weightItem.minimumWeightGrams) || 1)}
                  step={weightUnit === 'kg' ? '0.001' : '1'}
                  value={weightInput}
                  onChange={(event) => setWeightInput(event.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-gray-300 px-3 text-base text-gray-900 focus:border-gray-500 focus:outline-none"
                  autoFocus
                />
              </label>
              <div className="flex items-end gap-1 rounded-xl bg-gray-100 p-1">
                {(['g', 'kg'] as const).map((unit) => (
                  <button key={unit} type="button" onClick={() => setWeightUnit(unit)} className={`h-9 rounded-lg px-3 text-sm font-semibold ${weightUnit === unit ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>{unit}</button>
                ))}
              </div>
            </div>
            {Number(weightItem.minimumWeightGrams) > 1 && (
              <p className="mt-2 text-xs text-gray-500">{translateUi("Minimum")}{" "}{Number(weightItem.minimumWeightGrams)} g</p>
            )}
            <p className="mt-3 text-sm text-gray-500">{translateUi("Estimated item price:")}{" "}<span className="font-semibold text-gray-900">{formatMoney(getItemBasePrice(weightItem) * Math.max(0, itemWeightGrams()) / 1000)}</span></p>
            <div className="mt-5 flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setWeightItem(null)}>{translateUi("Cancel")}</Button>
              <Button type="button" className="flex-1" disabled={!Number.isInteger(itemWeightGrams()) || itemWeightGrams() < Math.max(1, Number(weightItem.minimumWeightGrams) || 1)} onClick={confirmWeightedCartItem}>{translateUi("Add to order")}</Button>
            </div>
          </div>
        </div>
      )}
      {persistedOrder && !confirmed && (
        <div className="fixed bottom-5 right-5 z-40 flex max-w-[calc(100vw-2.5rem)] items-stretch rounded-2xl border border-green-200 bg-white text-left shadow-2xl shadow-green-950/10 transition hover:-translate-y-0.5 hover:shadow-green-950/20">
          <button
            type="button"
            onClick={() => restorePersistedOrder(persistedOrder)}
            className="flex items-center gap-3 px-4 py-3"
          >
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700">
              <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-green-500 ring-2 ring-white" />
              <ShoppingCart className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-green-700">
                {t('publicBooking.persistedOrderBanner.checkStatus')}
              </span>
              <span className="mt-0.5 block truncate text-sm font-semibold text-gray-900">
                {format(new Date(`${persistedOrder.date}T12:00:00`), 'MMM d')} {" "}{translateUi("at")}{" "}{persistedOrder.time}
              </span>
              <span className="mt-0.5 block text-xs text-gray-500">
                {t('publicBooking.persistedOrderBanner.items', { count: persistedOrder.itemCount })} - {formatMoney(persistedOrder.total)}
              </span>
              {persistedOrder.items.some((item) => item.weightGrams != null) && (
                <span className="mt-1 block text-[10px] text-amber-700">{translateUi("Estimated total · final price after weighing, paid at collection")}</span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              writePersistedOrder(slug, null)
              setPersistedOrder(null)
            }}
            aria-label={t('publicBooking.buttons.back')}
            className="flex shrink-0 items-start justify-center px-2 pt-2 text-gray-400 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Left — form */}
      {renderFulfillmentSwitchSheet()}
      {renderPaymentCheckoutModal()}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-2 sm:px-6 sm:py-5 lg:px-10 lg:py-6 xl:px-14">

        {/* Logo (centered on the left half) */}
        {logoUrl && (
          <div className="mb-1 flex shrink-0 justify-center lg:mb-2">
            <img
              src={logoUrl}
              alt={`${restaurant.name} logo`}
              className="max-h-8 w-auto object-contain sm:max-h-10 lg:max-h-14"
            />
          </div>
        )}

        {/* Header */}
        <div className="mb-2 shrink-0 lg:mb-4">
          <div className={`grid items-end gap-3 ${effectiveMode === 'collection' ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold leading-tight text-gray-950 sm:text-3xl">
                {restaurant.name}
              </h1>
              {addressLine && <p className="mt-0.5 truncate text-xs text-gray-500 sm:mt-1 sm:text-sm">{addressLine}</p>}
            </div>
            {effectiveMode === 'collection' && (
              <FulfillmentSelector className="justify-self-stretch" />
            )}
          </div>
        </div>

        {/* ── Mode selection ──────────────────────────────────────────────── */}
        {effectiveMode === null && (
          <div className="flex-1 flex flex-col gap-3 max-w-lg">
            <p className="text-sm text-gray-500 mb-1">{t('publicBooking.modeSelection.prompt')}</p>
            <button
              type="button"
              onClick={() => handleSelectMode('reservation')}
              className="flex items-center gap-4 p-5 rounded-2xl border-2 border-gray-200 hover:border-gray-900 hover:bg-gray-50 transition-all text-left group"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 group-hover:bg-gray-200 transition-colors">
                <UtensilsCrossed className="h-6 w-6 text-gray-500" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900">{t('publicBooking.modeSelection.reservationTitle')}</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  {allowPreOrder
                    ? t('publicBooking.modeSelection.reservationDescriptionWithPreorder')
                    : t('publicBooking.modeSelection.reservationDescription')}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-400 shrink-0" />
            </button>
            <button
              type="button"
              disabled={!allowScheduledCollectionOrders && !acceptAsapOrders}
              onClick={() => handleSelectMode('collection')}
              className={`flex items-center gap-4 p-5 rounded-2xl border-2 text-left group transition-all ${
                !allowScheduledCollectionOrders && !acceptAsapOrders
                  ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'border-gray-200 hover:border-gray-900 hover:bg-gray-50'
              }`}
            >
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  !allowScheduledCollectionOrders && !acceptAsapOrders
                    ? 'bg-gray-200'
                    : 'bg-gray-100 group-hover:bg-gray-200'
                }`}
              >
                <Package className={`h-6 w-6 ${!allowScheduledCollectionOrders && !acceptAsapOrders ? 'text-gray-400' : 'text-gray-500'}`} />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900">{t('publicBooking.modeSelection.collectionTitle')}</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  {allowScheduledCollectionOrders
                    ? t('publicBooking.modeSelection.collectionDescriptionScheduled')
                    : acceptAsapOrders
                    ? t('publicBooking.modeSelection.collectionDescriptionAsap')
                    : t('publicBooking.modeSelection.collectionDescriptionUnavailable')}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-400 shrink-0" />
            </button>
            {collectionMenuError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                {collectionMenuError}
              </div>
            )}
          </div>
        )}

        {/* ── Reservation flow ────────────────────────────────────────────── */}
        {effectiveMode === 'reservation' && (
          <>
            <StepIndicator
              labels={allowPreOrder ? ALL_STEP_LABELS : NO_PREORDER_LABELS}
              visualStep={allowPreOrder ? step : step === 5 ? 4 : step}
            />

            <div className="min-h-0 flex-1">
              <AnimatePresence mode="wait">

                {/* STEP 1: Party size */}
                {step === 1 && (
                  <motion.div
                    key="r1"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-6">
                      <Users className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.reservation.partySizeTitle')}</h2>
                    </div>
                    <div className="flex items-center gap-4 mb-8">
                      <button
                        type="button"
                        onClick={() => setPeople((v) => Math.max(1, v - 1))}
                        disabled={people <= 1}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:border-gray-400 transition-colors disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="text-3xl font-bold text-gray-900 w-12 text-center tabular-nums">
                        {people}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPeople((v) => Math.min(20, v + 1))}
                        disabled={people >= 20}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:border-gray-400 transition-colors disabled:opacity-40"
                      >
                        +
                      </button>
                      <span className="text-gray-500 text-sm">
                        {people === 1 ? t('publicBooking.reservation.person') : t('publicBooking.reservation.people')}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mb-8">
                      {t('publicBooking.reservation.largeParties')}
                    </p>
                    {allowCollectionOrders ? (
                      <div className="flex gap-3">
                        <Button variant="ghost" className="flex-1" onClick={goBack}>
                          <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                        </Button>
                        <Button className="flex-1" size="lg" onClick={goNext}>
                          {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>
                      </div>
                    ) : (
                      <Button className="w-full" size="lg" onClick={goNext}>
                        {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    )}
                  </motion.div>
                )}

                {/* STEP 2: Date */}
                {step === 2 && (
                  <motion.div
                    key="r2"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-6">
                      <Calendar className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.reservation.chooseDate')}</h2>
                    </div>
                    {loadingOH ? (
                      <div className="text-sm text-gray-400 mb-6">{t('publicBooking.loadingAvailability')}</div>
                    ) : (
                      <div className="mb-6">
                        <SimpleDatePicker
                          value={date}
                          onChange={(d) => { setDate(d); setTime('') }}
                          openDates={reservationIsOpen}
                        />
                        <p className="text-xs text-gray-400 mt-3 flex items-center gap-1.5">
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500" />
                          {t('publicBooking.available')}
                        </p>
                      </div>
                    )}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBack}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button className="flex-1" onClick={goNext} disabled={!date}>
                        {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 3: Time */}
                {step === 3 && (
                  <motion.div
                    key="r3"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.reservation.chooseTime')}</h2>
                    </div>
                    {date && (
                      <p className="text-sm text-gray-500 mb-6">
                        {format(new Date(date), 'EEEE, MMMM d')}
                      </p>
                    )}
                    {reservationTimeSlots.length === 0 ? (
                      <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                        {t('publicBooking.reservation.noTimeSlots')}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-6">
                        {reservationTimeSlots.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => { setTime(slot); setSeatCheckError(null) }}
                            className={`px-3 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                              time === slot
                                ? 'bg-gray-900 text-white border-gray-900'
                                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                            }`}
                          >
                            {slot}
                          </button>
                        ))}
                      </div>
                    )}
                    {seatCheckError && (
                      <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700 mb-4">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        {seatCheckError}
                      </div>
                    )}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBack}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={goNext}
                        disabled={!time || seatCheckLoading}
                        loading={seatCheckLoading}
                      >
                        {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 4: Pre-order (optional) */}
                {step === 4 && (
                  <motion.div
                    key="r4"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <ShoppingCart className="h-5 w-5 text-gray-400" />
                        <h2 className="text-lg font-semibold text-gray-900">
                          {t('publicBooking.reservation.preOrderTitle')}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(5)}
                        className="text-sm text-gray-400 hover:text-gray-600 underline underline-offset-2"
                      >
                        {t('publicBooking.reservation.skip')}
                      </button>
                    </div>
                    <p className="text-sm text-gray-500 mb-5">
                      {t('publicBooking.reservation.preOrderDescription')}
                    </p>
                    {renderMenuGrid()}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBack}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button className="flex-1" onClick={() => setStep(5)}>
                        {preOrderItems.length > 0
                          ? t('publicBooking.buttons.continueWithItemsAdded', { count: preOrderItems.reduce((s, i) => s + i.quantity, 0) })
                          : t('publicBooking.buttons.continue')}{' '}
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 5: Contact */}
                {step === 5 && (
                  <motion.div
                    key="r5"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-6">
                      <User className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.reservation.yourDetails')}</h2>
                    </div>
                    {renderContactForm({
                      summaryLine: (
                        <div className="flex gap-4 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3 mb-6">
                          <span>
                            {people} {people === 1 ? t('publicBooking.reservation.person') : t('publicBooking.reservation.people')}
                          </span>
                          <span className="text-gray-300">·</span>
                          <span>{format(new Date(date), 'MMM d')}</span>
                          <span className="text-gray-300">·</span>
                          <span>{collectionAsap ? t('publicBooking.summary.asapWithTime', { time }) : time}</span>
                        </div>
                      ),
                      submitLabel: t('publicBooking.reservation.submit'),
                      onBack: goBack,
                    })}
                  </motion.div>
                )}

              </AnimatePresence>
            </div>
          </>
        )}

        {/* ── Collection flow ─────────────────────────────────────────────── */}
        {effectiveMode === 'collection' && (
          <>
            <CollectionSummaryBar />

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <AnimatePresence mode="wait">

                {/* C-STEP 1: Date */}
                {allowScheduledCollectionOrders && collectionStep === 1 && (
                  <motion.div
                    key="c1"
                    className="flex h-full min-h-0 flex-col"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-4 flex shrink-0 items-center gap-2">
                      <Calendar className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.collection.chooseDate')}</h2>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-3">
                      {loadingOH ? (
                        <div className="text-sm text-gray-400 mb-6">{t('publicBooking.loadingAvailability')}</div>
                      ) : collectionOpeningHours.length === 0 ? (
                        <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                          {collectionFulfillment === 'delivery'
                            ? t('publicBooking.collection.noDeliveryHours')
                            : t('publicBooking.collection.noOrderHours')}
                        </div>
                      ) : (
                        <div className="mb-6">
                          {renderAsapShortcut()}
                          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">{t('publicBooking.collection.orChooseDate')}</p>
                          <SimpleDatePicker
                            value={date}
                            onChange={(d) => { setDate(d); setTime(''); setCollectionAsap(false) }}
                            openDates={collectionIsOpen}
                          />
                          <p className="text-xs text-gray-400 mt-3 flex items-center gap-1.5">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500" />
                            {t('publicBooking.available')}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="-mx-3 flex shrink-0 items-center gap-2 border-t border-gray-100 bg-white px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 xl:-mx-14 xl:px-14">
                      <PublicLanguageSelect className="w-24 shrink-0 sm:w-32" />
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button className="flex-1" onClick={goNextCollection} disabled={!date}>
                        {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 2: Time */}
                {allowScheduledCollectionOrders && collectionStep === 2 && (
                  <motion.div
                    key="c2"
                    className="flex h-full min-h-0 flex-col"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-2 flex shrink-0 items-center gap-2">
                      <Clock className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">
                        {collectionFulfillment === 'delivery'
                          ? t('publicBooking.collection.chooseDeliveryTime')
                          : t('publicBooking.collection.chooseCollectionTime')}
                      </h2>
                    </div>
                    {date && (
                      <p className="mb-4 shrink-0 text-sm text-gray-500">
                        {format(new Date(date), 'EEEE, MMMM d')}
                      </p>
                    )}
                    <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-3">
                      {renderAsapShortcut()}
                      {collectionTimeSlots.length > 0 && (
                        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">
                          {t('publicBooking.collection.orChooseTime')}
                        </p>
                      )}
                      {collectionTimeSlots.length === 0 ? (
                        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-600">
                          {t('publicBooking.collection.noTimeSlots')}
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {collectionTimeSlots.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => { setTime(slot); setCollectionAsap(false) }}
                              className={`px-3 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                                time === slot
                                  ? 'bg-gray-900 text-white border-gray-900'
                                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                              }`}
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="-mx-3 flex shrink-0 gap-3 border-t border-gray-100 bg-white px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 xl:-mx-14 xl:px-14">
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={goNextCollection}
                        disabled={!time || menuLoading}
                        loading={menuLoading}
                      >
                        {t('publicBooking.buttons.continue')} <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 3: Menu (required) */}
                {collectionStep === 3 && (
                  <motion.div
                    key="c3"
                    className="flex h-full min-h-0 flex-col"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-gray-900">{translateUi("Choose your items")}</h2>
                      </div>
                      <div className="shrink-0 lg:hidden">
                        {renderOrderSummaryButton(true)}
                      </div>
                    </div>
                    <div className="mb-3 min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden rounded-2xl border border-gray-100 bg-white shadow-inner">
                      {renderMenuGrid({ showOrderButton: false })}
                    </div>
                    {collectionMenuError && (
                      <div className="mb-3 flex shrink-0 items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        {collectionMenuError}
                      </div>
                    )}
                    <div className="-mx-3 flex shrink-0 gap-3 border-t border-gray-100 bg-white px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 xl:-mx-14 xl:px-14">
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> {t('publicBooking.buttons.back')}
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={() => {
                          if (preOrderItems.length > 0 && !isDesktopViewport) {
                            setOrderSummaryOpen(true)
                            return
                          }
                          goNextCollection()
                        }}
                        disabled={menuLoading}
                      >
                        {preOrderItems.length > 0
                          ? t('publicBooking.buttons.continueWithItems', { count: preOrderItems.reduce((s, i) => s + i.quantity, 0) })
                          : t('publicBooking.buttons.continue')}{' '}
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 4: Contact */}
                {collectionStep === 4 && (
                  <motion.div
                    key="c4"
                    className="flex h-full min-h-0 flex-col"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-4 flex shrink-0 items-center gap-2">
                      <User className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">{t('publicBooking.collection.yourDetails')}</h2>
                    </div>
                    {renderContactForm({
                      summaryLine: (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3">
                          <span className="flex items-center gap-1.5">
                            {collectionFulfillment === 'delivery' ? (
                              <>
                                <Bike className="h-3.5 w-3.5 text-gray-400" /> {t('publicBooking.fulfillment.delivery')}
                              </>
                            ) : (
                              <>
                                <Package className="h-3.5 w-3.5 text-gray-400" /> {t('publicBooking.fulfillment.collection')}
                              </>
                            )}
                          </span>
                          <span className="text-gray-300">·</span>
                          <span>{format(new Date(date), 'MMM d')}</span>
                          <span className="text-gray-300">·</span>
                          <span>{collectionAsap ? t('publicBooking.summary.asapWithTime', { time }) : time}</span>
                        </div>
                      ),
                      submitLabel:
                        onlinePaymentsAvailable && paymentMethod === 'card'
                          ? 'Continue to card payment'
                          : t('publicBooking.collection.submit'),
                      onBack: goBackCollection,
                      showDeliveryFields: true,
                      contained: true,
                    })}
                  </motion.div>
                )}

              </AnimatePresence>
            </div>
          </>
        )}

      </div>

      {effectiveMode === 'collection' && collectionStep !== 1 && !confirmed ? (
        renderDesktopBasket()
      ) : (
        <div className="hidden h-screen shrink-0 bg-gray-100 lg:block lg:w-[34%] xl:w-[36%]">
          {coverImageUrl ? (
            <img
              src={coverImageUrl}
              alt={`${restaurant.name} cover`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-gray-300">
              <div className="text-6xl mb-4">🍽️</div>
              <p className="text-sm font-medium">{restaurant.name}</p>
            </div>
          )}
        </div>
      )}

    </div>
  )
}
