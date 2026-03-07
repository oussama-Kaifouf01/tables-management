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
import { todayISO } from '@/lib/utils/date'

// ─── Types ────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3 | 4

const STEP_LABELS = ['Party size', 'Date', 'Time', 'Contact']

// ─── Form schema (step 4) ──────────────────────────────────────────────────

function buildStep4Schema(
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

type Step4Form = {
  name: string
  phone: string
  email?: string
  message?: string
  acceptedTerms: true
  [key: string]: unknown
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: Step }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {STEP_LABELS.map((label, i) => {
        const n = (i + 1) as Step
        const done = current > n
        const active = current === n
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
            {n < 4 && (
              <div
                className={`h-px w-8 sm:w-12 mb-4 transition-colors ${
                  current > n ? 'bg-green-500' : 'bg-gray-200'
                }`}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Date picker with open-day highlighting ────────────────────────────────

interface DatePickerProps {
  value: string
  onChange: (date: string) => void
  openDates: (date: Date) => boolean
}

function SimpleDatePicker({ value, onChange, openDates }: DatePickerProps) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // Show 28 days starting from today
  const days: Date[] = Array.from({ length: 42 }, (_, i) => addDays(today, i))

  // Group into weeks of 7
  const weeks: Date[][] = []
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7))
  }

  const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  return (
    <div className="w-full">
      <div className="grid grid-cols-7 mb-1">
        {DAY_LABELS.map((d) => (
          <div key={d} className="text-center text-xs text-gray-400 font-medium py-1">
            {d}
          </div>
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

  // Booking state collected across steps
  const [people, setPeople] = useState(2)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [tableDocumentIds, setTableDocumentIds] = useState('')
  const [seatCheckLoading, setSeatCheckLoading] = useState(false)
  const [seatCheckError, setSeatCheckError] = useState<string | null>(null)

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

  const schema = buildStep4Schema(showEmail, requireEmail, questions, hasTerms)
  const form = useForm<Step4Form>({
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

  // Computed availability
  const timeSlots = date ? getSlotsForDate(openingHours, date) : []

  const isOpen = (d: Date) => isDateOpen(d, openingHours)

  // Step navigation
  const canGoNext = () => {
    if (step === 1) return people >= 1
    if (step === 2) return !!date
    if (step === 3) return !!time
    return false
  }

  const goNext = async () => {
    if (step === 3) {
      // Fetch availability to get the right tableDocumentIds before asking for contact info
      setSeatCheckLoading(true)
      setSeatCheckError(null)
      try {
        const res = await fetch(
          `${STRAPI_URL}/api/public/availability?slug=${encodeURIComponent(slug)}&date=${encodeURIComponent(date)}&people=${people}&time=${encodeURIComponent(time)}`,
        )
        const json = await res.json()
        const slot = json?.data?.requestedSlot
        if (!slot) {
          setSeatCheckError('This time slot is no longer available. Please choose another time.')
          return
        }
        setTableDocumentIds(slot.tableDocumentIds ?? '')
        setStep(4)
      } catch {
        setSeatCheckError('Failed to check availability. Please try again.')
      } finally {
        setSeatCheckLoading(false)
      }
      return
    }
    if (step < 4) setStep((s) => (s + 1) as Step)
  }

  const goBack = () => {
    if (step > 1) setStep((s) => (s - 1) as Step)
  }

  const onSubmit = async (data: Step4Form) => {
    const customAnswers: Record<string, unknown> = {}
    for (const q of questions) {
      customAnswers[q.label] = data[`q_${q.id}`]
    }
    try {
      const result = await createBooking.mutateAsync({
        restaurantSlug: slug,
        date,
        time,
        people,
        guest: {
          name: data.name,
          phone: data.phone,
          email: data.email || undefined,
        },
        message: data.message,
        customAnswers,
        acceptedTerms: true,
        tableDocumentIds: tableDocumentIds || undefined,
      })
      setConfirmationId(result.data?.bookosId ?? result.data?.documentId ?? '')
      setConfirmed(true)
    } catch (err) {
      form.setError('root', {
        message: err instanceof Error ? err.message : 'Failed to submit booking. Please try again.',
      })
    }
  }

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (loadingRestaurant) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-2 w-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </div>
      </div>
    )
  }

  // ── Not found / not enabled ─────────────────────────────────────────────────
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
  const addressLine = [
    address?.address1,
    address?.city,
    address?.country,
  ].filter(Boolean).join(', ')

  // ── Confirmation ────────────────────────────────────────────────────────────
  if (confirmed) {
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
              <span className="font-medium">{people} {people === 1 ? 'person' : 'people'}</span>
            </div>
            {confirmationId && (
              <div className="flex justify-between pt-1 border-t border-gray-200 mt-2">
                <span className="text-gray-500">Ref #</span>
                <span className="font-mono text-xs text-gray-600">{confirmationId.slice(-8).toUpperCase()}</span>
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
            Book a table at {restaurant.name}
          </h1>
          {addressLine && (
            <p className="text-gray-500 mt-1 text-sm">{addressLine}</p>
          )}
        </div>

        {/* Step indicator */}
        <StepIndicator current={step} />

        {/* Step content */}
        <div className="flex-1">
          <AnimatePresence mode="wait">

            {/* STEP 1: Party size */}
            {step === 1 && (
              <motion.div
                key="step1"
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
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:border-gray-400 transition-colors disabled:opacity-40"
                    disabled={people <= 1}
                  >
                    −
                  </button>
                  <span className="text-3xl font-bold text-gray-900 w-12 text-center tabular-nums">
                    {people}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPeople((v) => Math.min(20, v + 1))}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:border-gray-400 transition-colors disabled:opacity-40"
                    disabled={people >= 20}
                  >
                    +
                  </button>
                  <span className="text-gray-500 text-sm">{people === 1 ? 'person' : 'people'}</span>
                </div>

                <p className="text-xs text-gray-400 mb-8">
                  For parties larger than 20, please contact us directly.
                </p>

                <Button className="w-full" size="lg" onClick={goNext}>
                  Continue <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </motion.div>
            )}

            {/* STEP 2: Date */}
            {step === 2 && (
              <motion.div
                key="step2"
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
                key="step3"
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
                  <Button className="flex-1" onClick={goNext} disabled={!time || seatCheckLoading} loading={seatCheckLoading}>
                    Continue <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </motion.div>
            )}

            {/* STEP 4: Contact & agreement */}
            {step === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                <div className="flex items-center gap-2 mb-6">
                  <User className="h-5 w-5 text-gray-400" />
                  <h2 className="text-lg font-semibold text-gray-900">Your details</h2>
                </div>

                {/* Booking summary */}
                <div className="flex gap-4 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3 mb-6">
                  <span>{people} {people === 1 ? 'person' : 'people'}</span>
                  <span className="text-gray-300">·</span>
                  <span>{format(new Date(date), 'MMM d')}</span>
                  <span className="text-gray-300">·</span>
                  <span>{time}</span>
                </div>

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

                  {/* Custom questions */}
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
                            {q.label}{q.required ? ' *' : ''}
                          </label>
                          <select
                            className="w-full h-10 px-3 text-sm rounded-xl border border-gray-200 text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400"
                            {...form.register(`q_${q.id}` as any)}
                          >
                            <option value="">Select an option…</option>
                            {(q.options ?? []).map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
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

                  {/* Terms & conditions */}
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
                            terms & conditions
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

                  {/* Root error */}
                  {form.formState.errors.root && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">
                      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                      {form.formState.errors.root.message}
                    </div>
                  )}

                  <div className="flex gap-3 pt-2">
                    <Button type="button" variant="ghost" className="flex-1" onClick={goBack}>
                      <ChevronLeft className="h-4 w-4 mr-1" /> Back
                    </Button>
                    <Button
                      type="submit"
                      className="flex-1"
                      loading={createBooking.isPending}
                    >
                      Request booking <Check className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </form>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </div>

      {/* Right — cover image (hidden on mobile) */}
      <div className="hidden lg:block lg:w-[40%] xl:w-[45%] relative bg-gray-100 shrink-0">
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
