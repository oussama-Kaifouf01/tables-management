import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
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
} from 'lucide-react'
import { format, addDays } from 'date-fns'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  usePublicRestaurant,
  usePublicOpeningHours,
  useCreatePublicBooking,
  type CustomQuestion,
} from '@/lib/queries/useBookingPageConfig'
import { isDateOpen, getSlotsForDate } from '@/lib/utils/availability'

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3 | 4 | 5
type CollectionStep = 1 | 2 | 3 | 4
type Mode = 'reservation' | 'collection' | null

const ALL_STEP_LABELS = ['Party size', 'Date', 'Time', 'Pre-order', 'Contact']
const NO_PREORDER_LABELS = ['Party size', 'Date', 'Time', 'Contact']
const COLLECTION_STEP_LABELS = ['Date', 'Time', 'Menu', 'Contact']

// ─── Form schema ──────────────────────────────────────────────────────────────

function buildContactSchema(
  showEmail: boolean,
  requireEmail: boolean,
  questions: CustomQuestion[],
  requireTerms: boolean,
) {
  const base = {
    name: z.string().min(1, 'Name is required'),
    phone: z.string().min(1, 'Phone is required'),
    email: showEmail
      ? requireEmail
        ? z.string().email('Invalid email').min(1, 'Email is required')
        : z.string().email('Invalid email').optional().or(z.literal(''))
      : z.string().optional(),
    message: z.string().optional(),
    acceptedTerms: requireTerms
      ? z.literal(true, { errorMap: () => ({ message: 'You must accept the terms & conditions' }) })
      : z.boolean().optional(),
  }
  const customShape: Record<string, z.ZodTypeAny> = {}
  for (const q of questions) {
    customShape[`q_${q.id}`] = q.required
      ? z.string().min(1, `"${q.label}" is required`)
      : z.string().optional()
  }
  return z.object({ ...base, ...customShape })
}

type ContactForm = {
  name: string
  phone: string
  email?: string
  message?: string
  acceptedTerms: true
  [key: string]: unknown
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StepIndicator({ labels, visualStep }: { labels: string[]; visualStep: number }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {labels.map((label, i) => {
        const n = i + 1
        const done = visualStep > n
        const active = visualStep === n
        return (
          <div key={n} className="flex items-center gap-2">
            <div className="flex flex-col items-center gap-1">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                  done
                    ? 'bg-green-500 text-white'
                    : active
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-400'
                }`}
              >
                {done ? <Check className="h-4 w-4" /> : n}
              </div>
              <span
                className={`text-xs hidden sm:block ${
                  active ? 'text-gray-900 font-medium' : 'text-gray-400'
                }`}
              >
                {label}
              </span>
            </div>
            {n < labels.length && (
              <div
                className={`h-px w-8 sm:w-12 mb-4 transition-colors ${
                  visualStep > n ? 'bg-green-500' : 'bg-gray-200'
                }`}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Date picker ──────────────────────────────────────────────────────────────

interface DatePickerProps {
  value: string
  onChange: (date: string) => void
  openDates: (date: Date) => boolean
}

function SimpleDatePicker({ value, onChange, openDates }: DatePickerProps) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days: Date[] = Array.from({ length: 42 }, (_, i) => addDays(today, i))
  const weeks: Date[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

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
                  relative flex flex-col items-center justify-center h-10 rounded-lg text-sm font-medium transition-colors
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

export default function PublicBookingPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const [step, setStep] = useState<Step>(1)
  const [confirmed, setConfirmed] = useState(false)
  const [confirmationId, setConfirmationId] = useState('')
  const [termsExpanded, setTermsExpanded] = useState(false)

  // Mode
  const [mode, setMode] = useState<Mode>(null)
  const [collectionStep, setCollectionStep] = useState<CollectionStep>(1)
  const [collectionMenuError, setCollectionMenuError] = useState<string | null>(null)
  const [menuLoading, setMenuLoading] = useState(false)

  // Shared booking state
  const [people, setPeople] = useState(2)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [tableDocumentIds, setTableDocumentIds] = useState('')
  const [seatCheckLoading, setSeatCheckLoading] = useState(false)
  const [seatCheckError, setSeatCheckError] = useState<string | null>(null)
  const [preOrderItems, setPreOrderItems] = useState<
    { menuItemDocumentId: string; quantity: number; name: string; price: number }[]
  >([])
  const [menuItems, setMenuItems] = useState<any[]>([])
  const [menuCategories, setMenuCategories] = useState<any[]>([])
  const [menuCategoryId, setMenuCategoryId] = useState<string | null>(null)

  // Data fetching
  const { data: restaurantResp, isLoading: loadingRestaurant } = usePublicRestaurant(slug)
  const restaurants = (restaurantResp as any)?.data
  const restaurant = Array.isArray(restaurants) ? restaurants[0] : null
  const config = restaurant?.bookingPageConfig ?? null

  const { data: ohResp, isLoading: loadingOH } = usePublicOpeningHours(
    restaurant?.documentId ?? null,
  )
  const openingHours = (ohResp as any)?.data ?? []

  const createBooking = useCreatePublicBooking()

  const questions: CustomQuestion[] = config?.customQuestions ?? []
  const showEmail = config?.showEmail ?? true
  const requireEmail = config?.requireEmail ?? false
  const hasTerms = !!(config?.termsAndConditions?.trim())
  const allowPreOrder = config?.allowPreOrder ?? false
  const allowCollectionOrders = config?.allowCollectionOrders ?? false

  // When collection orders are not enabled, skip mode selection and go straight to reservation
  const effectiveMode: Mode = !allowCollectionOrders && mode === null ? 'reservation' : mode

  const schema = buildContactSchema(showEmail, requireEmail, questions, hasTerms)
  const form = useForm<ContactForm>({
    resolver: zodResolver(schema) as any,
    defaultValues: { name: '', phone: '', email: '', message: '', acceptedTerms: false as any },
  })

  const STRAPI_URL =
    import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ?? 'http://localhost:1337'

  const coverImageUrl = config?.coverImage
    ? config.coverImage.url.startsWith('http')
      ? config.coverImage.url
      : `${STRAPI_URL}${config.coverImage.url}`
    : null

  const timeSlots = date ? getSlotsForDate(openingHours, date) : []
  const isOpen = (d: Date) => isDateOpen(d, openingHours)

  // ── Mode selection ─────────────────────────────────────────────────────────

  const handleSelectMode = (selected: 'reservation' | 'collection') => {
    setStep(1)
    setCollectionStep(1)
    setDate('')
    setTime('')
    setPreOrderItems([])
    setMenuItems([])
    setMenuCategories([])
    setSeatCheckError(null)
    setCollectionMenuError(null)
    setMode(selected)
  }

  // ── Reservation navigation ─────────────────────────────────────────────────

  const goNext = async () => {
    if (step === 3) {
      setSeatCheckLoading(true)
      setSeatCheckError(null)
      try {
        const fetches: Promise<Response>[] = [
          fetch(
            `${STRAPI_URL}/api/public/availability?slug=${encodeURIComponent(slug)}&date=${encodeURIComponent(date)}&people=${people}&time=${encodeURIComponent(time)}`,
          ),
        ]
        if (allowPreOrder) {
          fetches.push(
            fetch(`${STRAPI_URL}/api/public/menu?slug=${encodeURIComponent(slug)}`),
          )
        }
        const [availRes, menuRes] = await Promise.all(fetches)
        const availJson = await availRes.json()
        const slot = availJson?.data?.requestedSlot
        if (!slot) {
          setSeatCheckError('This time slot is no longer available. Please choose another time.')
          return
        }
        setTableDocumentIds(slot.tableDocumentIds ?? '')
        if (allowPreOrder && menuRes?.ok) {
          const menuJson = await menuRes.json()
          const items = menuJson?.data ?? []
          setMenuItems(items)
          const cats = Array.from(
            new Map(
              items
                .filter((i: any) => i.category)
                .map((i: any) => [i.category.documentId, i.category]),
            ).values(),
          )
          setMenuCategories(cats as any[])
          setStep(4)
        } else {
          setStep(5)
        }
      } catch {
        setSeatCheckError('Failed to check availability. Please try again.')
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

  const fetchMenu = async () => {
    if (menuItems.length > 0) return
    setMenuLoading(true)
    try {
      const res = await fetch(
        `${STRAPI_URL}/api/public/menu?slug=${encodeURIComponent(slug)}`,
      )
      if (res.ok) {
        const json = await res.json()
        const items = json?.data ?? []
        setMenuItems(items)
        const cats = Array.from(
          new Map(
            items
              .filter((i: any) => i.category)
              .map((i: any) => [i.category.documentId, i.category]),
          ).values(),
        )
        setMenuCategories(cats as any[])
      }
    } catch {
      // ignore — empty menu shown
    } finally {
      setMenuLoading(false)
    }
  }

  const goNextCollection = async () => {
    if (collectionStep === 1) {
      if (!date) return
      setCollectionStep(2)
    } else if (collectionStep === 2) {
      if (!time) return
      await fetchMenu()
      setCollectionStep(3)
    } else if (collectionStep === 3) {
      if (preOrderItems.length === 0) {
        setCollectionMenuError('Please select at least one item to continue.')
        return
      }
      setCollectionMenuError(null)
      setCollectionStep(4)
    }
  }

  const goBackCollection = () => {
    if (collectionStep === 1) {
      setMode(null)
      setDate('')
      setTime('')
      setPreOrderItems([])
    } else {
      setCollectionStep((s) => (s - 1) as CollectionStep)
    }
  }

  // ── Menu qty helpers ───────────────────────────────────────────────────────

  const adjustQty = (
    menuItemDocumentId: string,
    name: string,
    price: number,
    delta: number,
  ) => {
    setPreOrderItems((prev) => {
      const existing = prev.find((i) => i.menuItemDocumentId === menuItemDocumentId)
      if (existing) {
        const newQty = existing.quantity + delta
        if (newQty <= 0) return prev.filter((i) => i.menuItemDocumentId !== menuItemDocumentId)
        return prev.map((i) =>
          i.menuItemDocumentId === menuItemDocumentId ? { ...i, quantity: newQty } : i,
        )
      }
      if (delta > 0) return [...prev, { menuItemDocumentId, quantity: delta, name, price }]
      return prev
    })
    if (delta > 0) setCollectionMenuError(null)
  }

  // ── Submit ─────────────────────────────────────────────────────────────────

  const onSubmit = async (data: ContactForm) => {
    const customAnswers: Record<string, unknown> = {}
    for (const q of questions) customAnswers[q.label] = data[`q_${q.id}`]

    try {
      if (mode === 'collection') {
        const result = await createBooking.mutateAsync({
          restaurantSlug: slug,
          date,
          time,
          people: 1,
          source: 'collection',
          guest: { name: data.name, phone: data.phone, email: data.email || undefined },
          message: data.message,
          customAnswers,
          acceptedTerms: true,
          preOrderItems: preOrderItems.map((i) => ({
            menuItemDocumentId: i.menuItemDocumentId,
            quantity: i.quantity,
          })),
        })
        setConfirmationId(result.data?.bookosId ?? result.data?.documentId ?? '')
        setConfirmed(true)
      } else {
        const result = await createBooking.mutateAsync({
          restaurantSlug: slug,
          date,
          time,
          people,
          guest: { name: data.name, phone: data.phone, email: data.email || undefined },
          message: data.message,
          customAnswers,
          acceptedTerms: true,
          tableDocumentIds: tableDocumentIds || undefined,
          preOrderItems:
            preOrderItems.length > 0
              ? preOrderItems.map((i) => ({
                  menuItemDocumentId: i.menuItemDocumentId,
                  quantity: i.quantity,
                }))
              : undefined,
        })
        setConfirmationId(result.data?.bookosId ?? result.data?.documentId ?? '')
        setConfirmed(true)
      }
    } catch (err) {
      form.setError('root', {
        message: err instanceof Error ? err.message : 'Failed to submit. Please try again.',
      })
    }
  }

  // ── Menu grid (shared between pre-order and collection) ────────────────────

  const MenuGrid = () => (
    <>
      {menuCategories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
          <button
            type="button"
            onClick={() => setMenuCategoryId(null)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              menuCategoryId === null
                ? 'bg-gray-900 text-white border-gray-900'
                : 'border-gray-200 text-gray-600 hover:border-gray-400'
            }`}
          >
            All
          </button>
          {menuCategories.map((cat: any) => (
            <button
              key={cat.documentId}
              type="button"
              onClick={() => setMenuCategoryId(cat.documentId)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                menuCategoryId === cat.documentId
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'border-gray-200 text-gray-600 hover:border-gray-400'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}
      {menuLoading ? (
        <p className="text-sm text-gray-400 py-8 text-center">Loading menu…</p>
      ) : menuItems.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">No menu items available.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          {menuItems
            .filter((item: any) => !menuCategoryId || item.category?.documentId === menuCategoryId)
            .map((item: any) => {
              const inOrder = preOrderItems.find((i) => i.menuItemDocumentId === item.documentId)
              return (
                <div
                  key={item.documentId}
                  className={`rounded-xl border p-3 transition-colors ${
                    inOrder ? 'border-gray-900 bg-gray-50' : 'border-gray-200'
                  }`}
                >
                  <p className="text-sm font-medium text-gray-900 leading-tight mb-0.5 line-clamp-2">
                    {item.name}
                  </p>
                  <p className="text-xs text-gray-400 mb-3">€{Number(item.basePrice).toFixed(2)}</p>
                  <div className="flex items-center gap-2">
                    {inOrder ? (
                      <>
                        <button
                          type="button"
                          onClick={() => adjustQty(item.documentId, item.name, item.basePrice, -1)}
                          className="h-7 w-7 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 transition-colors"
                        >
                          <Minus className="h-3 w-3 text-gray-600" />
                        </button>
                        <span className="text-sm font-bold text-gray-900 min-w-[1.25rem] text-center">
                          {inOrder.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustQty(item.documentId, item.name, item.basePrice, 1)}
                          className="h-7 w-7 rounded-full bg-gray-900 flex items-center justify-center"
                        >
                          <Plus className="h-3 w-3 text-white" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => adjustQty(item.documentId, item.name, item.basePrice, 1)}
                        className="flex items-center gap-1 text-xs font-medium text-gray-600 border border-gray-200 rounded-full px-2.5 py-1 hover:border-gray-400 transition-colors"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
        </div>
      )}
      {preOrderItems.length > 0 && (
        <div className="bg-gray-50 rounded-xl p-3 mb-4 text-sm text-gray-600">
          {preOrderItems.map((i) => (
            <div key={i.menuItemDocumentId} className="flex justify-between">
              <span>
                {i.quantity}× {i.name}
              </span>
              <span className="text-gray-400">€{(i.price * i.quantity).toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )

  // ── Contact form (shared) ──────────────────────────────────────────────────

  const ContactForm = ({
    summaryLine,
    submitLabel,
    onBack,
  }: {
    summaryLine: React.ReactNode
    submitLabel: string
    onBack: () => void
  }) => (
    <>
      {summaryLine}
      <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-4">
        <Input
          label="Name *"
          placeholder="Your full name"
          error={form.formState.errors.name?.message}
          {...form.register('name')}
        />
        <Input
          label="Phone *"
          type="tel"
          placeholder="+1 234 567 890"
          error={form.formState.errors.phone?.message}
          {...form.register('phone')}
        />
        {showEmail && (
          <Input
            label={`Email${requireEmail ? ' *' : ''}`}
            type="email"
            placeholder="your@email.com"
            error={(form.formState.errors as any).email?.message}
            {...form.register('email')}
          />
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Message (optional)
          </label>
          <textarea
            rows={3}
            placeholder="Any special requests or notes…"
            className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400 resize-none"
            {...form.register('message')}
          />
        </div>

        {questions.map((q) => (
          <div key={q.id}>
            {q.type === 'text' ? (
              <Input
                label={`${q.label}${q.required ? ' *' : ''}`}
                placeholder="Your answer…"
                error={(form.formState.errors as any)[`q_${q.id}`]?.message}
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
                  <option value="">Select an option…</option>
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
                I have read and accept the{' '}
                <button
                  type="button"
                  onClick={() => setTermsExpanded((v) => !v)}
                  className="underline text-gray-900 hover:text-gray-600"
                >
                  terms &amp; conditions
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

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" className="flex-1" onClick={onBack}>
            <ChevronLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <Button type="submit" className="flex-1" loading={createBooking.isPending}>
            {submitLabel} <Check className="h-4 w-4 ml-1" />
          </Button>
        </div>
      </form>
    </>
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
          <h1 className="text-lg font-semibold text-gray-900 mb-1">Restaurant not found</h1>
          <p className="text-sm text-gray-500">
            The booking page you're looking for doesn't exist or is no longer available.
          </p>
        </div>
      </div>
    )
  }

  if (!config || config.enabled !== true) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-sm px-4">
          <AlertCircle className="h-10 w-10 text-gray-400 mx-auto mb-3" />
          <h1 className="text-lg font-semibold text-gray-900 mb-1">Booking unavailable</h1>
          <p className="text-sm text-gray-500">
            Online reservations are not currently available at <strong>{restaurant.name}</strong>.
            Please contact the restaurant directly.
          </p>
        </div>
      </div>
    )
  }

  const address = restaurant.address
  const addressLine = [address?.address1, address?.city, address?.country]
    .filter(Boolean)
    .join(', ')

  // ── Confirmation ────────────────────────────────────────────────────────────

  if (confirmed) {
    if (mode === 'collection') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
          <div className="text-center max-w-md w-full bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 mx-auto mb-4">
              <Check className="h-8 w-8 text-green-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Order received!</h1>
            <p className="text-gray-600 mb-4">
              Your collection order at <strong>{restaurant.name}</strong> has been placed. We'll have it ready for you.
            </p>
            <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 mb-6 space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-500">Date</span>
                <span className="font-medium">{format(new Date(date), 'EEEE, MMMM d, yyyy')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Collection time</span>
                <span className="font-medium">{time}</span>
              </div>
              {preOrderItems.length > 0 && (
                <div className="pt-2 border-t border-gray-200 mt-1 space-y-0.5">
                  {preOrderItems.map((i) => (
                    <div key={i.menuItemDocumentId} className="flex justify-between">
                      <span>
                        {i.quantity}× {i.name}
                      </span>
                      <span className="text-gray-400">€{(i.price * i.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
              {confirmationId && (
                <div className="flex justify-between pt-1 border-t border-gray-200 mt-1">
                  <span className="text-gray-500">Ref #</span>
                  <span className="font-mono text-xs text-gray-600">
                    {confirmationId.slice(-8).toUpperCase()}
                  </span>
                </div>
              )}
            </div>
            <p className="text-xs text-gray-400">
              Please contact {restaurant.name} if you need to modify or cancel your order.
            </p>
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
          <h1 className="text-2xl font-bold text-gray-900 mb-2">You're all set!</h1>
          <p className="text-gray-600 mb-4">
            Your booking request at <strong>{restaurant.name}</strong> has been received. We'll
            confirm your reservation shortly.
          </p>
          <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 mb-6 space-y-1">
            <div className="flex justify-between">
              <span className="text-gray-500">Date</span>
              <span className="font-medium">{format(new Date(date), 'EEEE, MMMM d, yyyy')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Time</span>
              <span className="font-medium">{time}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Party size</span>
              <span className="font-medium">
                {people} {people === 1 ? 'person' : 'people'}
              </span>
            </div>
            {confirmationId && (
              <div className="flex justify-between pt-1 border-t border-gray-200 mt-2">
                <span className="text-gray-500">Ref #</span>
                <span className="font-mono text-xs text-gray-600">
                  {confirmationId.slice(-8).toUpperCase()}
                </span>
              </div>
            )}
          </div>
          <p className="text-xs text-gray-400">
            Please contact {restaurant.name} if you need to modify or cancel your booking.
          </p>
        </div>
      </div>
    )
  }

  // ── Main layout ─────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">

      {/* Left — form */}
      <div className="flex-1 flex flex-col min-h-screen lg:min-h-0 px-4 py-8 sm:px-8 lg:px-12 xl:px-16 overflow-y-auto">

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 leading-tight">
            {effectiveMode === 'collection'
              ? `Order for collection at ${restaurant.name}`
              : `Book a table at ${restaurant.name}`}
          </h1>
          {addressLine && <p className="text-gray-500 mt-1 text-sm">{addressLine}</p>}
        </div>

        {/* ── Mode selection ──────────────────────────────────────────────── */}
        {effectiveMode === null && (
          <div className="flex-1 flex flex-col gap-3 max-w-lg">
            <p className="text-sm text-gray-500 mb-1">What would you like to do?</p>
            <button
              type="button"
              onClick={() => handleSelectMode('reservation')}
              className="flex items-center gap-4 p-5 rounded-2xl border-2 border-gray-200 hover:border-gray-900 hover:bg-gray-50 transition-all text-left group"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 group-hover:bg-gray-200 transition-colors">
                <UtensilsCrossed className="h-6 w-6 text-gray-500" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900">Reserve a table</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  Book a table for dining in{allowPreOrder ? ', with optional pre-order' : ''}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-400 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode('collection')}
              className="flex items-center gap-4 p-5 rounded-2xl border-2 border-gray-200 hover:border-gray-900 hover:bg-gray-50 transition-all text-left group"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-100 group-hover:bg-gray-200 transition-colors">
                <Package className="h-6 w-6 text-gray-500" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-gray-900">Order for collection</p>
                <p className="text-sm text-gray-500 mt-0.5">
                  Browse our menu and pick up your order
                </p>
              </div>
              <ChevronRight className="h-5 w-5 text-gray-400 shrink-0" />
            </button>
          </div>
        )}

        {/* ── Reservation flow ────────────────────────────────────────────── */}
        {effectiveMode === 'reservation' && (
          <>
            <StepIndicator
              labels={allowPreOrder ? ALL_STEP_LABELS : NO_PREORDER_LABELS}
              visualStep={allowPreOrder ? step : step === 5 ? 4 : step}
            />

            <div className="flex-1">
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
                      <h2 className="text-lg font-semibold text-gray-900">How many people?</h2>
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
                        {people === 1 ? 'person' : 'people'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mb-8">
                      For parties larger than 20, please contact us directly.
                    </p>
                    {allowCollectionOrders ? (
                      <div className="flex gap-3">
                        <Button variant="ghost" className="flex-1" onClick={goBack}>
                          <ChevronLeft className="h-4 w-4 mr-1" /> Back
                        </Button>
                        <Button className="flex-1" size="lg" onClick={goNext}>
                          Continue <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>
                      </div>
                    ) : (
                      <Button className="w-full" size="lg" onClick={goNext}>
                        Continue <ChevronRight className="h-4 w-4 ml-1" />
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
                      <h2 className="text-lg font-semibold text-gray-900">Choose a date</h2>
                    </div>
                    {loadingOH ? (
                      <div className="text-sm text-gray-400 mb-6">Loading availability…</div>
                    ) : openingHours.length === 0 ? (
                      <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                        No opening hours configured. Please contact the restaurant directly.
                      </div>
                    ) : (
                      <div className="mb-6">
                        <SimpleDatePicker
                          value={date}
                          onChange={(d) => { setDate(d); setTime('') }}
                          openDates={isOpen}
                        />
                        <p className="text-xs text-gray-400 mt-3 flex items-center gap-1.5">
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500" />
                          Available days
                        </p>
                      </div>
                    )}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBack}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button className="flex-1" onClick={goNext} disabled={!date}>
                        Continue <ChevronRight className="h-4 w-4 ml-1" />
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
                      <h2 className="text-lg font-semibold text-gray-900">Choose a time</h2>
                    </div>
                    {date && (
                      <p className="text-sm text-gray-500 mb-6">
                        {format(new Date(date), 'EEEE, MMMM d')}
                      </p>
                    )}
                    {timeSlots.length === 0 ? (
                      <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                        No available time slots for this date. Please choose a different day.
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-6">
                        {timeSlots.map((slot) => (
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
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={goNext}
                        disabled={!time || seatCheckLoading}
                        loading={seatCheckLoading}
                      >
                        Continue <ChevronRight className="h-4 w-4 ml-1" />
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
                          Pre-order (optional)
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(5)}
                        className="text-sm text-gray-400 hover:text-gray-600 underline underline-offset-2"
                      >
                        Skip
                      </button>
                    </div>
                    <p className="text-sm text-gray-500 mb-5">
                      Let the kitchen know what you'd like in advance. You can still order more
                      when you arrive.
                    </p>
                    <MenuGrid />
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBack}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button className="flex-1" onClick={() => setStep(5)}>
                        {preOrderItems.length > 0
                          ? `Continue (${preOrderItems.reduce((s, i) => s + i.quantity, 0)} item${preOrderItems.reduce((s, i) => s + i.quantity, 0) !== 1 ? 's' : ''} added)`
                          : 'Continue'}{' '}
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
                      <h2 className="text-lg font-semibold text-gray-900">Your details</h2>
                    </div>
                    <ContactForm
                      summaryLine={
                        <div className="flex gap-4 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3 mb-6">
                          <span>
                            {people} {people === 1 ? 'person' : 'people'}
                          </span>
                          <span className="text-gray-300">·</span>
                          <span>{format(new Date(date), 'MMM d')}</span>
                          <span className="text-gray-300">·</span>
                          <span>{time}</span>
                        </div>
                      }
                      submitLabel="Request booking"
                      onBack={goBack}
                    />
                  </motion.div>
                )}

              </AnimatePresence>
            </div>
          </>
        )}

        {/* ── Collection flow ─────────────────────────────────────────────── */}
        {effectiveMode === 'collection' && (
          <>
            <StepIndicator labels={COLLECTION_STEP_LABELS} visualStep={collectionStep} />

            <div className="flex-1">
              <AnimatePresence mode="wait">

                {/* C-STEP 1: Date */}
                {collectionStep === 1 && (
                  <motion.div
                    key="c1"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-6">
                      <Calendar className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">Choose a date</h2>
                    </div>
                    {loadingOH ? (
                      <div className="text-sm text-gray-400 mb-6">Loading availability…</div>
                    ) : openingHours.length === 0 ? (
                      <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                        No opening hours configured. Please contact the restaurant directly.
                      </div>
                    ) : (
                      <div className="mb-6">
                        {/* ASAP shortcut */}
                        {isOpen(new Date()) && (() => {
                          const todayStr = format(new Date(), 'yyyy-MM-dd')
                          const nowMins = new Date().getHours() * 60 + new Date().getMinutes()
                          const nearestSlot = getSlotsForDate(openingHours, todayStr).find((s) => {
                            const [h, m] = s.split(':').map(Number)
                            return h * 60 + m >= nowMins
                          }) ?? null
                          const isAsapSelected = date === todayStr && !!time && time === nearestSlot
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setDate(todayStr)
                                if (nearestSlot) setTime(nearestSlot)
                              }}
                              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 mb-4 transition-colors text-left ${
                                isAsapSelected
                                  ? 'border-gray-900 bg-gray-900 text-white'
                                  : 'border-gray-200 hover:border-gray-400 text-gray-700'
                              }`}
                            >
                              <span className="text-lg">⚡</span>
                              <div>
                                <p className="font-semibold text-sm">ASAP — Today</p>
                                <p className={`text-xs mt-0.5 ${isAsapSelected ? 'text-gray-300' : 'text-gray-400'}`}>
                                  {nearestSlot ? `Next available: ${nearestSlot}` : format(new Date(), 'EEEE, MMMM d')}
                                </p>
                              </div>
                            </button>
                          )
                        })()}
                        <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Or choose a date</p>
                        <SimpleDatePicker
                          value={date}
                          onChange={(d) => { setDate(d); setTime('') }}
                          openDates={isOpen}
                        />
                        <p className="text-xs text-gray-400 mt-3 flex items-center gap-1.5">
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500" />
                          Available days
                        </p>
                      </div>
                    )}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button className="flex-1" onClick={goNextCollection} disabled={!date}>
                        Continue <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 2: Time */}
                {collectionStep === 2 && (
                  <motion.div
                    key="c2"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <Clock className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">
                        Choose a collection time
                      </h2>
                    </div>
                    {date && (
                      <p className="text-sm text-gray-500 mb-6">
                        {format(new Date(date), 'EEEE, MMMM d')}
                      </p>
                    )}
                    {timeSlots.length === 0 ? (
                      <div className="text-sm text-amber-600 bg-amber-50 rounded-lg p-3 mb-6">
                        No available time slots for this date. Please choose a different day.
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-6">
                        {timeSlots.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setTime(slot)}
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
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={goNextCollection}
                        disabled={!time || menuLoading}
                        loading={menuLoading}
                      >
                        Continue <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 3: Menu (required) */}
                {collectionStep === 3 && (
                  <motion.div
                    key="c3"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <ShoppingCart className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">Your order</h2>
                    </div>
                    <p className="text-sm text-gray-500 mb-5">
                      Select at least one item for your collection order.
                    </p>
                    <MenuGrid />
                    {collectionMenuError && (
                      <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700 mb-4">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        {collectionMenuError}
                      </div>
                    )}
                    <div className="flex gap-3">
                      <Button variant="ghost" className="flex-1" onClick={goBackCollection}>
                        <ChevronLeft className="h-4 w-4 mr-1" /> Back
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={goNextCollection}
                        disabled={menuLoading}
                      >
                        {preOrderItems.length > 0
                          ? `Continue (${preOrderItems.reduce((s, i) => s + i.quantity, 0)} item${preOrderItems.reduce((s, i) => s + i.quantity, 0) !== 1 ? 's' : ''})`
                          : 'Continue'}{' '}
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </motion.div>
                )}

                {/* C-STEP 4: Contact */}
                {collectionStep === 4 && (
                  <motion.div
                    key="c4"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="flex items-center gap-2 mb-6">
                      <User className="h-5 w-5 text-gray-400" />
                      <h2 className="text-lg font-semibold text-gray-900">Your details</h2>
                    </div>
                    <ContactForm
                      summaryLine={
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3 mb-6">
                          <span className="flex items-center gap-1.5">
                            <Package className="h-3.5 w-3.5 text-gray-400" /> Collection
                          </span>
                          <span className="text-gray-300">·</span>
                          <span>{format(new Date(date), 'MMM d')}</span>
                          <span className="text-gray-300">·</span>
                          <span>{time}</span>
                        </div>
                      }
                      submitLabel="Place order"
                      onBack={goBackCollection}
                    />
                  </motion.div>
                )}

              </AnimatePresence>
            </div>
          </>
        )}

      </div>

      {/* Right — cover image */}
      <div className="hidden lg:block lg:w-[40%] xl:w-[45%] sticky top-0 h-screen shrink-0 bg-gray-100">
        {coverImageUrl ? (
          <img
            src={coverImageUrl}
            alt={`${restaurant.name} cover`}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-300">
            <div className="text-6xl mb-4">🍽️</div>
            <p className="text-sm font-medium">{restaurant.name}</p>
          </div>
        )}
      </div>

    </div>
  )
}
