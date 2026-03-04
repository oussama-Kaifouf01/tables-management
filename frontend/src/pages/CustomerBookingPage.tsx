import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Globe,
  Copy,
  ExternalLink,
  ImageIcon,
  FileText,
  Mail,
  MessageSquarePlus,
  Check,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Upload,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { toast } from 'sonner'
import { useMyRestaurant, useUpdateRestaurant } from '@/lib/queries/useRestaurants'
import {
  useBookingPageConfig,
  useUpsertBookingPageConfig,
  uploadCoverImage,
  type CustomQuestion,
} from '@/lib/queries/useBookingPageConfig'
import { useAppStore } from '@/lib/store/useAppStore'

// ─── Sub-components ────────────────────────────────────────────────────────────

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
        checked ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-bg-elevated)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function StepDots({ total, current }: { total: number; current: number }) {
  return (
    <div className="flex items-center justify-center gap-3 mb-8">
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1
        const done = current > n
        const active = current === n
        return (
          <div key={n} className="flex items-center gap-3">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                done || active
                  ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]'
              }`}
            >
              {done ? <Check className="h-4 w-4" /> : n}
            </div>
            {n < total && (
              <div
                className={`h-px w-10 transition-colors ${
                  current > n ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-border-subtle)]'
                }`}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

const STEP_VARIANTS = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
}
const TRANSITION = { duration: 0.25, ease: [0.25, 0.46, 0.45, 0.94] as const }

// ─── Main Component ───────────────────────────────────────────────────────────

function toSlug(name: string) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export default function CustomerBookingPage() {
  const { data: restaurantResp } = useMyRestaurant()
  const restaurant = Array.isArray((restaurantResp as any)?.data)
    ? (restaurantResp as any).data[0]
    : null
  const restaurantDocumentId = useAppStore((s) => s.restaurantId)

  const { data: configResp } = useBookingPageConfig()
  const existingConfig = Array.isArray((configResp as any)?.data)
    ? (configResp as any).data[0]
    : null

  const upsertConfig = useUpsertBookingPageConfig()
  const updateRestaurant = useUpdateRestaurant()

  // Auto-generate a slug from the restaurant name if none is saved yet
  const savedSlug = restaurant?.slug ?? ''
  const derivedSlug = !savedSlug && restaurant?.name ? toSlug(restaurant.name) : ''
  const [slug, setSlug] = useState('')
  const slugAutoSaved = useRef(false)
  useEffect(() => {
    if (savedSlug) {
      setSlug(savedSlug)
    } else if (derivedSlug && restaurantDocumentId && !slugAutoSaved.current) {
      slugAutoSaved.current = true
      setSlug(derivedSlug)
      updateRestaurant.mutate({ documentId: restaurantDocumentId, slug: derivedSlug } as any)
    }
  }, [savedSlug, derivedSlug, restaurantDocumentId])

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1)
  const [done, setDone] = useState(false)

  // Wizard state
  const [enabled, setEnabled] = useState(true)
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null)
  const [coverImagePreview, setCoverImagePreview] = useState<string | null>(null)
  const [existingCoverImageId, setExistingCoverImageId] = useState<number | null>(null)
  const [terms, setTerms] = useState('')
  const [showEmail, setShowEmail] = useState(true)
  const [requireEmail, setRequireEmail] = useState(false)
  const [questions, setQuestions] = useState<CustomQuestion[]>([])
  const [newQLabel, setNewQLabel] = useState('')
  const [newQType, setNewQType] = useState<'text' | 'select'>('text')
  const [newQRequired, setNewQRequired] = useState(false)
  const [newQOptions, setNewQOptions] = useState('')
  const [expandedQ, setExpandedQ] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  // Tracks whether we've already applied the initial config load → prevents
  // re-triggering after the user manually enters the wizard and saves again.
  const initialLoadApplied = useRef(false)

  // Pre-fill wizard state AND auto-show summary when a saved config is found on load
  useEffect(() => {
    if (!existingConfig) return
    setEnabled(existingConfig.enabled ?? false)
    setTerms(existingConfig.termsAndConditions ?? '')
    setShowEmail(existingConfig.showEmail ?? true)
    setRequireEmail(existingConfig.requireEmail ?? false)
    setQuestions(existingConfig.customQuestions ?? [])
    if (existingConfig.coverImage?.id) {
      setExistingCoverImageId(existingConfig.coverImage.id)
      const url: string = existingConfig.coverImage.url
      const STRAPI = import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ?? 'http://localhost:1337'
      setCoverImagePreview(url.startsWith('http') ? url : `${STRAPI}${url}`)
    }
    // On first load only: skip straight to the summary screen
    if (!initialLoadApplied.current) {
      initialLoadApplied.current = true
      setDone(true)
    }
  }, [existingConfig])

  const publicUrl = `${window.location.origin}/${slug}`

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCoverImageFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => setCoverImagePreview(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const addQuestion = () => {
    if (!newQLabel.trim()) return
    const q: CustomQuestion = {
      id: `q-${Date.now()}`,
      label: newQLabel.trim(),
      type: newQType,
      required: newQRequired,
      options:
        newQType === 'select'
          ? newQOptions.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
    }
    setQuestions((prev) => [...prev, q])
    setNewQLabel('')
    setNewQOptions('')
    setNewQRequired(false)
    setNewQType('text')
  }

  const removeQuestion = (id: string) => setQuestions((prev) => prev.filter((q) => q.id !== id))

  const handleSaveAndFinish = async () => {
    try {
      let coverImageId: number | null | undefined = undefined
      if (coverImageFile) {
        coverImageId = await uploadCoverImage(coverImageFile)
      } else if (existingCoverImageId) {
        coverImageId = existingCoverImageId
      }

      await upsertConfig.mutateAsync({
        enabled,
        coverImageId,
        termsAndConditions: terms,
        showEmail,
        requireEmail,
        customQuestions: questions,
      })

      if (restaurantDocumentId) {
        await updateRestaurant.mutateAsync({
          documentId: restaurantDocumentId,
          featureCustomerPage: enabled,
        } as any)
      }

      setDone(true)
    } catch {
      // errors handled in mutations
    }
  }

  // ── Persistent URL banner (shown on all screens when slug is known) ──────────

  const UrlBanner = slug ? (
    <div className="flex items-center gap-2 p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] mb-6 max-w-xl">
      <Globe className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
      <span className="flex-1 text-sm font-mono text-[var(--color-text-primary)] truncate">
        {publicUrl}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => { navigator.clipboard.writeText(publicUrl); toast.success('Link copied') }}
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => window.open(publicUrl, '_blank')}
      >
        <ExternalLink className="h-3.5 w-3.5" />
      </Button>
    </div>
  ) : null

  // ── Confirmation screen ────────────────────────────────────────────────────

  if (done) {
    return (
      <div>
        <PageHeader
          title="Customer Booking Page"
          description="Public online reservation page for your guests"
        />
        {UrlBanner}
        <div className="max-w-xl">
          <Card className="p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-accent-amber-dim)] mx-auto mb-4">
              <Check className="h-7 w-7 text-[var(--color-accent-amber)]" />
            </div>
            <h2 className="text-xl font-bold text-[var(--color-text-primary)] mb-2">
              Booking page configured!
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)] mb-6">
              Your public booking page is {enabled ? 'live and accepting reservations' : 'saved (currently disabled)'}.
            </p>
            <div className="flex gap-3 justify-center">
              <Button variant="secondary" onClick={() => { setDone(false); setStep(1) }}>
                Edit settings
              </Button>
              <Button onClick={() => window.open(publicUrl, '_blank')}>
                <ExternalLink className="h-4 w-4 mr-1" /> Preview page
              </Button>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  // ── Wizard ─────────────────────────────────────────────────────────────────

  return (
    <div>
      <PageHeader
        title="Customer Booking Page"
        description="Set up your public online reservation page"
      />
      {UrlBanner}
      <div className="max-w-xl">
        <StepDots total={5} current={step} />

        <AnimatePresence mode="wait">

          {/* STEP 1: Enable & URL */}
          {step === 1 && (
            <motion.div key="s1" {...STEP_VARIANTS} transition={TRANSITION}>
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-blue-500/10 mb-3">
                    <Globe className="h-6 w-6 text-blue-400" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Enable your booking page
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1 text-center">
                    Turn it on so guests can make reservations directly
                  </p>
                </div>

                <div className="flex items-center justify-between p-4 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] mb-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">
                      Enable public booking page
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                      Guests can discover and book at your restaurant
                    </p>
                  </div>
                  <Toggle checked={enabled} onChange={() => setEnabled((v) => !v)} />
                </div>

                <Button className="w-full" size="lg" onClick={() => setStep(2)}>
                  Continue <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Card>
            </motion.div>
          )}

          {/* STEP 2: Cover image */}
          {step === 2 && (
            <motion.div key="s2" {...STEP_VARIANTS} transition={TRANSITION}>
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-purple-500/10 mb-3">
                    <ImageIcon className="h-6 w-6 text-purple-400" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Cover image
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1 text-center">
                    Shown on the right side of your booking page
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                />

                {coverImagePreview ? (
                  <div className="relative mb-4 rounded-[var(--radius-lg)] overflow-hidden border border-[var(--color-border-default)]">
                    <img src={coverImagePreview} alt="Cover preview" className="w-full h-48 object-cover" />
                    <button
                      type="button"
                      onClick={() => { setCoverImagePreview(null); setCoverImageFile(null); setExistingCoverImageId(null) }}
                      className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full mb-4 flex flex-col items-center justify-center gap-2 h-40 rounded-[var(--radius-lg)] border-2 border-dashed border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:border-[var(--color-accent-amber)]/50 hover:text-[var(--color-text-secondary)] transition-colors cursor-pointer"
                  >
                    <Upload className="h-6 w-6" />
                    <span className="text-sm">Click to upload image</span>
                    <span className="text-xs">JPG, PNG, WebP — max 5 MB recommended</span>
                  </button>
                )}

                {coverImagePreview && (
                  <Button variant="secondary" size="sm" className="mb-4" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="h-3.5 w-3.5 mr-1" /> Change image
                  </Button>
                )}

                <div className="flex gap-3">
                  <Button variant="ghost" className="flex-1" onClick={() => setStep(1)}>
                    <ArrowLeft className="h-4 w-4 mr-1" /> Back
                  </Button>
                  <Button className="flex-1" onClick={() => setStep(3)}>
                    {coverImagePreview ? 'Continue' : 'Skip'} <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 3: Terms & Conditions */}
          {step === 3 && (
            <motion.div key="s3" {...STEP_VARIANTS} transition={TRANSITION}>
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-accent-green-dim)] mb-3">
                    <FileText className="h-6 w-6 text-[var(--color-accent-green)]" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Terms & Conditions
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1 text-center">
                    Guests must accept these before booking. Leave blank to skip.
                  </p>
                </div>

                <textarea
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder={`Enter your booking terms and conditions here…\n\ne.g. Cancellations must be made at least 24 hours in advance. No-shows may be charged a fee.`}
                  rows={8}
                  className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50 resize-none mb-4"
                />

                <div className="flex gap-3">
                  <Button variant="ghost" className="flex-1" onClick={() => setStep(2)}>
                    <ArrowLeft className="h-4 w-4 mr-1" /> Back
                  </Button>
                  <Button className="flex-1" onClick={() => setStep(4)}>
                    {terms.trim() ? 'Continue' : 'Skip'} <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 4: Contact fields */}
          {step === 4 && (
            <motion.div key="s4" {...STEP_VARIANTS} transition={TRANSITION}>
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-orange-500/10 mb-3">
                    <Mail className="h-6 w-6 text-orange-400" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Contact fields
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1 text-center">
                    Name and phone are always required. Configure email below.
                  </p>
                </div>

                <div className="space-y-3 mb-6">
                  <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] opacity-60 pointer-events-none select-none">
                    <div>
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">Name</p>
                      <p className="text-xs text-[var(--color-text-muted)]">Always shown, always required</p>
                    </div>
                    <span className="text-xs font-medium text-[var(--color-accent-amber)]">Required</span>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] opacity-60 pointer-events-none select-none">
                    <div>
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">Phone</p>
                      <p className="text-xs text-[var(--color-text-muted)]">Always shown, always required</p>
                    </div>
                    <span className="text-xs font-medium text-[var(--color-accent-amber)]">Required</span>
                  </div>

                  <div className="p-3 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-sm font-medium text-[var(--color-text-primary)]">Email</p>
                        <p className="text-xs text-[var(--color-text-muted)]">Show email field to guests</p>
                      </div>
                      <Toggle
                        checked={showEmail}
                        onChange={() => { setShowEmail((v) => !v); if (showEmail) setRequireEmail(false) }}
                      />
                    </div>
                    {showEmail && (
                      <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border-subtle)]">
                        <p className="text-xs text-[var(--color-text-secondary)]">Make email required</p>
                        <Toggle checked={requireEmail} onChange={() => setRequireEmail((v) => !v)} />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] opacity-60 pointer-events-none select-none">
                    <div>
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">Message</p>
                      <p className="text-xs text-[var(--color-text-muted)]">Always shown, optional</p>
                    </div>
                    <span className="text-xs text-[var(--color-text-muted)]">Optional</span>
                  </div>
                </div>

                <div className="flex gap-3">
                  <Button variant="ghost" className="flex-1" onClick={() => setStep(3)}>
                    <ArrowLeft className="h-4 w-4 mr-1" /> Back
                  </Button>
                  <Button className="flex-1" onClick={() => setStep(5)}>
                    Continue <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 5: Custom questions */}
          {step === 5 && (
            <motion.div key="s5" {...STEP_VARIANTS} transition={TRANSITION}>
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-accent-amber-dim)] mb-3">
                    <MessageSquarePlus className="h-6 w-6 text-[var(--color-accent-amber)]" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Custom questions
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1 text-center">
                    Extra questions shown to guests during checkout. Leave empty to skip.
                  </p>
                </div>

                {questions.length > 0 && (
                  <div className="space-y-2 mb-4">
                    {questions.map((q) => (
                      <div
                        key={q.id}
                        className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] overflow-hidden"
                      >
                        <div
                          className="flex items-center gap-3 px-3 py-2.5 cursor-pointer"
                          onClick={() => setExpandedQ((prev) => (prev === q.id ? null : q.id))}
                        >
                          <span className="flex-1 text-sm text-[var(--color-text-primary)] font-medium">
                            {q.label}
                          </span>
                          <span className="text-xs text-[var(--color-text-muted)]">
                            {q.type} · {q.required ? 'required' : 'optional'}
                          </span>
                          {expandedQ === q.id ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); removeQuestion(q.id) }}
                            className="p-1 rounded text-[var(--color-text-muted)] hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {expandedQ === q.id && q.type === 'select' && (
                          <div className="px-3 pb-2.5 text-xs text-[var(--color-text-secondary)]">
                            Options: {(q.options ?? []).join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-3 space-y-2 mb-6">
                  <p className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">
                    Add question
                  </p>
                  <input
                    placeholder="Question (e.g. Do you have allergies?)"
                    value={newQLabel}
                    onChange={(e) => setNewQLabel(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addQuestion())}
                    className="w-full h-9 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-base)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={newQType}
                      onChange={(e) => setNewQType(e.target.value as 'text' | 'select')}
                      className="h-8 px-2 rounded-[var(--radius-md)] bg-[var(--color-bg-base)] text-sm text-[var(--color-text-primary)] border border-[var(--color-border-default)] focus:outline-none"
                    >
                      <option value="text">Text</option>
                      <option value="select">Dropdown</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newQRequired}
                        onChange={() => setNewQRequired((v) => !v)}
                        className="rounded"
                      />
                      Required
                    </label>
                    <Button variant="secondary" size="sm" onClick={addQuestion} type="button" className="ml-auto h-8">
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add
                    </Button>
                  </div>
                  {newQType === 'select' && (
                    <input
                      placeholder="Options, comma-separated (e.g. Birthday, Anniversary)"
                      value={newQOptions}
                      onChange={(e) => setNewQOptions(e.target.value)}
                      className="w-full h-9 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-base)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
                    />
                  )}
                </div>

                <div className="flex gap-3">
                  <Button variant="ghost" className="flex-1" onClick={() => setStep(4)}>
                    <ArrowLeft className="h-4 w-4 mr-1" /> Back
                  </Button>
                  <Button
                    className="flex-1"
                    onClick={handleSaveAndFinish}
                    loading={upsertConfig.isPending || updateRestaurant.isPending}
                  >
                    Save & Finish <Check className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  )
}
