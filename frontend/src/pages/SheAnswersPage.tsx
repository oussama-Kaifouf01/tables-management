import { useState, useCallback, useRef } from 'react'
import { motion } from 'framer-motion'
import { Conversation } from '@11labs/client'
import {
  Phone,
  PhoneCall,
  Mic,
  MicOff,
  Zap,
  Copy,
  Check,
  RefreshCw,
  PowerOff,
  ChevronDown,
  ChevronUp,
  Clock,
  User,
  Bot,
  Loader2,
  ArrowRight,
  ArrowLeft,
  MapPin,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Volume2,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { useOpeningHours } from '@/lib/queries/useOpeningHours'
import { storage } from '@/utils/storage'
import { toast } from 'sonner'
import {
  useProvisionSheAnswers,
  useDeprovisionSheAnswers,
  useSyncSheAnswers,
  useSheAnswersConversations,
  useSheAnswersConversation,
  useSheAnswersAvailableNumber,
  useAgentConfig,
  useUpdateAgentConfig,
  type SheAnswersConversation,
} from '@/lib/queries/useSheAnswers'

// ── Helpers ────────────────────────────────────────────────────

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function formatTimestamp(unixSecs: number): string {
  return new Date(unixSecs * 1000).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const STRAPI_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/api\/?$/, '') ??
  'http://localhost:1337'

// ── Voice options ──────────────────────────────────────────────

const VOICE_OPTIONS = [
  {
    voiceId: 'nBGpwX2gxJKzCm2Z6Oxj',
    name: 'Bec',
    tag: 'Receptionist',
    accent: 'British',
    gender: 'Female',
    description: 'Polished and professional — purpose-built for front-of-house calls.',
  },
  {
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah',
    tag: 'Reassuring',
    accent: 'American',
    gender: 'Female',
    description: 'Mature, calm and confident — puts callers immediately at ease.',
  },
  {
    voiceId: 'XrExE9yKIg1WjnnlVkGX',
    name: 'Matilda',
    tag: 'Professional',
    accent: 'American',
    gender: 'Female',
    description: 'Knowledgeable and clear — great for information-heavy conversations.',
  },
  {
    voiceId: 'hpp4J3VqNfWAUOO0d1Us',
    name: 'Bella',
    tag: 'Warm',
    accent: 'American',
    gender: 'Female',
    description: 'Bright, warm and approachable — feels like talking to a real team member.',
  },
  {
    voiceId: 'hmMWXCj9K7N5mCPcRkfC',
    name: 'Rory',
    tag: 'Irish',
    accent: 'Irish',
    gender: 'Male',
    description: 'Friendly Irish accent — natural and conversational for local restaurants.',
  },
]

const DEFAULT_VOICE_ID = VOICE_OPTIONS[0].voiceId

// Module-level ref so we can stop the current track from any call
let _currentAudio: HTMLAudioElement | null = null
let _currentAudioUrl: string | null = null

function stopCurrentAudio(setPlaying: (id: string | null) => void) {
  if (_currentAudio) {
    _currentAudio.pause()
    _currentAudio.src = ''
    _currentAudio = null
  }
  if (_currentAudioUrl) {
    URL.revokeObjectURL(_currentAudioUrl)
    _currentAudioUrl = null
  }
  setPlaying(null)
}

async function playVoicePreview(
  voiceId: string,
  playingVoiceId: string | null,
  setLoading: (id: string | null) => void,
  setPlaying: (id: string | null) => void,
) {
  // Toggle: clicking the playing voice stops it
  if (playingVoiceId === voiceId) {
    stopCurrentAudio(setPlaying)
    return
  }
  // Stop any other voice that's playing or loading
  stopCurrentAudio(setPlaying)

  setLoading(voiceId)
  try {
    const token = storage.getToken()
    const res = await fetch(`${STRAPI_URL}/api/she-answers/voice-preview/${voiceId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new Error(body?.error?.message ?? `Preview failed (${res.status})`)
    }
    const json = await res.json()
    const bytes = Uint8Array.from(atob(json.data.audio), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], { type: 'audio/mpeg' })
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    _currentAudio = audio
    _currentAudioUrl = url
    audio.onended = () => {
      URL.revokeObjectURL(url)
      _currentAudio = null
      _currentAudioUrl = null
      setPlaying(null)
    }
    setPlaying(voiceId)
    await audio.play()
  } catch (err: any) {
    toast.error(err?.message ?? 'Could not play voice preview')
    setPlaying(null)
  } finally {
    setLoading(null)
  }
}

function SoundWave() {
  const heights = [4, 10, 7, 12, 5, 9, 4]
  return (
    <div className="flex items-center gap-px h-4">
      {heights.map((h, i) => (
        <motion.div
          key={i}
          className="w-0.5 rounded-full bg-purple-400"
          animate={{ height: [h * 0.5, h, h * 0.5] }}
          transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.07, ease: 'easeInOut' }}
          style={{ height: h }}
        />
      ))}
    </div>
  )
}

// ── Activation Wizard ──────────────────────────────────────────

function ActivationWizard({
  onActivate,
  isPending,
}: {
  onActivate: (voiceId: string) => void
  isPending: boolean
}) {
  const [step, setStep] = useState(1)
  const [selectedVoiceId, setSelectedVoiceId] = useState(DEFAULT_VOICE_ID)
  const [previewLoading, setPreviewLoading] = useState<string | null>(null)
  const [previewPlaying, setPreviewPlaying] = useState<string | null>(null)

  const { data: restaurantRes } = useMyRestaurant()
  const { data: ohRes } = useOpeningHours()
  const { data: availableNumberData, isLoading: isLoadingNumber } = useSheAnswersAvailableNumber(step >= 3)

  const restaurant = Array.isArray((restaurantRes as any)?.data)
    ? (restaurantRes as any).data[0]
    : null
  const openingHours: any[] = (ohRes as any)?.data ?? []
  const activeOH = openingHours.filter((oh: any) => !oh.special)

  const hasPhone = !!restaurant?.phone
  const hasAddress = !!(restaurant?.address?.city || restaurant?.address?.address1)
  const hasHours = activeOH.length > 0

  const STEPS = ['How it works', 'Choose voice', 'Review setup', 'Confirm']

  return (
    <Card>
      {/* Step indicator */}
      <CardHeader className="pb-3 border-b border-[var(--color-border-subtle)]">
        <div className="flex items-center gap-0">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-center">
              <div
                className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  step === n
                    ? 'bg-purple-600 text-white'
                    : step > n
                    ? 'bg-purple-500/20 text-purple-400'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]'
                }`}
              >
                {step > n ? <Check className="h-3.5 w-3.5" /> : n}
              </div>
              {n < 4 && (
                <div
                  className={`h-px w-6 mx-1 transition-colors ${
                    step > n ? 'bg-purple-500/40' : 'bg-[var(--color-border-subtle)]'
                  }`}
                />
              )}
            </div>
          ))}
          <span className="ml-3 text-xs text-[var(--color-text-muted)]">
            {STEPS[step - 1]}
          </span>
        </div>
      </CardHeader>

      <CardContent className="pt-5">

        {/* ── Step 1: How it works ── */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
                Your AI phone receptionist
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)]">
                SheAnswers picks up every call to your restaurant, answers questions about
                availability, and books tables — 24 hours a day, with no human needed.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  icon: Phone,
                  title: 'A dedicated phone number',
                  desc: 'You get a real phone number to add to your Google listing, website, and social profiles.',
                },
                {
                  icon: Calendar,
                  title: 'Checks availability in real time',
                  desc: 'The agent calls your booking system to confirm open slots before offering them to the caller.',
                },
                {
                  icon: Mic,
                  title: 'Creates bookings automatically',
                  desc: 'Once the guest confirms, SheAnswers creates the reservation directly in your bookings.',
                },
                {
                  icon: Zap,
                  title: 'Stays up to date',
                  desc: 'Opening hours, restaurant info, and availability sync automatically whenever you make changes.',
                },
              ].map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="flex gap-3 p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]"
                >
                  <div className="h-8 w-8 rounded-lg bg-purple-500/10 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4 text-purple-400" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">{title}</p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-1">
              <Button
                onClick={() => setStep(2)}
                className="bg-purple-600 hover:bg-purple-500 text-white"
              >
                Next
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 2: Choose voice ── */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
                Choose your agent's voice
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)]">
                This is the voice your customers will hear when they call. Click{' '}
                <Volume2 className="h-3.5 w-3.5 inline-block mb-0.5" /> to hear a sample.
              </p>
            </div>

            <div className="space-y-2">
              {VOICE_OPTIONS.map((v) => {
                const isSelected = selectedVoiceId === v.voiceId
                const isLoadingPreview = previewLoading === v.voiceId
                const isPlayingPreview = previewPlaying === v.voiceId
                return (
                  <button
                    key={v.voiceId}
                    onClick={() => setSelectedVoiceId(v.voiceId)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-purple-500/60 bg-purple-500/8'
                        : 'border-[var(--color-border-subtle)] hover:border-[var(--color-border-default)] bg-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Selection ring */}
                        <div
                          className={`h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'border-purple-500 bg-purple-500'
                              : 'border-[var(--color-border-default)]'
                          }`}
                        >
                          {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                              {v.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[0.6rem] font-bold uppercase tracking-wide bg-purple-500/15 text-purple-400">
                              {v.tag}
                            </span>
                            <span className="text-xs text-[var(--color-text-muted)]">
                              {v.accent} · {v.gender}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--color-text-muted)] mt-0.5 truncate">
                            {v.description}
                          </p>
                        </div>
                      </div>

                      {/* Preview button */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          playVoicePreview(v.voiceId, previewPlaying, setPreviewLoading, setPreviewPlaying)
                        }}
                        disabled={isLoadingPreview}
                        className={`h-8 w-8 shrink-0 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 ${
                          isPlayingPreview
                            ? 'bg-purple-500/10 text-purple-400'
                            : 'hover:bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-purple-400'
                        }`}
                        title={isPlayingPreview ? 'Stop preview' : 'Preview voice'}
                      >
                        {isLoadingPreview ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : isPlayingPreview ? (
                          <SoundWave />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <Button
                onClick={() => setStep(3)}
                className="bg-purple-600 hover:bg-purple-500 text-white"
              >
                Next
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 3: Review setup ── */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
                Review your restaurant info
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)]">
                SheAnswers uses this data to answer caller questions. Make sure it's complete before
                activating.
              </p>
            </div>

            <div className="space-y-2">
              {/* Restaurant name */}
              <div className="p-3 rounded-lg border border-[var(--color-border-subtle)] space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Restaurant
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--color-text-primary)]">
                    {restaurant?.name ?? '—'}
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-green-400" />
                </div>
              </div>

              {/* Phone */}
              <div
                className={`p-3 rounded-lg border space-y-1 ${
                  hasPhone
                    ? 'border-[var(--color-border-subtle)]'
                    : 'border-amber-500/30 bg-amber-500/5'
                }`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Phone number
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--color-text-primary)]">
                    {hasPhone ? (
                      restaurant.phone
                    ) : (
                      <span className="text-amber-400">Not set — add in Settings</span>
                    )}
                  </span>
                  {hasPhone ? (
                    <CheckCircle2 className="h-4 w-4 text-green-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-400" />
                  )}
                </div>
              </div>

              {/* Address */}
              <div
                className={`p-3 rounded-lg border space-y-1 ${
                  hasAddress
                    ? 'border-[var(--color-border-subtle)]'
                    : 'border-amber-500/30 bg-amber-500/5'
                }`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Address
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--color-text-primary)]">
                    {hasAddress ? (
                      [restaurant?.address?.address1, restaurant?.address?.city]
                        .filter(Boolean)
                        .join(', ')
                    ) : (
                      <span className="text-amber-400">Not set — add in Settings</span>
                    )}
                  </span>
                  {hasAddress ? (
                    <CheckCircle2 className="h-4 w-4 text-green-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-400" />
                  )}
                </div>
              </div>

              {/* Opening hours */}
              <div
                className={`p-3 rounded-lg border space-y-2 ${
                  hasHours
                    ? 'border-[var(--color-border-subtle)]'
                    : 'border-red-500/30 bg-red-500/5'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Opening hours
                  </p>
                  {hasHours ? (
                    <CheckCircle2 className="h-4 w-4 text-green-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-red-400" />
                  )}
                </div>
                {hasHours ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeOH.map((oh: any) => (
                      <span
                        key={oh.id}
                        className="px-2 py-0.5 rounded text-xs bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)]"
                      >
                        {DAY_NAMES[oh.day] ?? `Day ${oh.day}`} {oh.open}–{oh.close}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-red-400">
                    No opening hours set — the agent won't be able to check availability.{' '}
                    <a href="/opening-hours" className="underline">
                      Set them up first.
                    </a>
                  </p>
                )}
              </div>

              {/* Selected voice summary */}
              <div className="p-3 rounded-lg border border-[var(--color-border-subtle)] space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Voice
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--color-text-primary)]">
                    {VOICE_OPTIONS.find((v) => v.voiceId === selectedVoiceId)?.name ?? 'Bec'}
                  </span>
                  <button
                    onClick={() => setStep(2)}
                    className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
                  >
                    Change
                  </button>
                </div>
              </div>

              {/* Assigned phone number preview */}
              <div className="p-3 rounded-lg border border-purple-500/30 bg-purple-500/5 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  Phone number that will be assigned
                </p>
                <div className="flex items-center justify-between">
                  {isLoadingNumber ? (
                    <span className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Checking availability…
                    </span>
                  ) : availableNumberData?.phoneNumber ? (
                    <span className="text-sm font-semibold text-[var(--color-text-primary)] tracking-wide">
                      {availableNumberData.phoneNumber}
                    </span>
                  ) : (
                    <span className="text-sm text-red-400">No numbers available — contact support</span>
                  )}
                  {availableNumberData?.phoneNumber && (
                    <span className="flex items-center gap-1 text-xs text-purple-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                      Available
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button variant="outline" onClick={() => setStep(2)}>
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <Button
                onClick={() => setStep(4)}
                disabled={!hasHours || !availableNumberData?.phoneNumber}
                className="bg-purple-600 hover:bg-purple-500 text-white disabled:opacity-50"
              >
                Next
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 4: Confirm & activate ── */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
                Ready to activate
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Clicking "Activate SheAnswers" will:
              </p>
            </div>

            <div className="space-y-2 text-sm">
              {[
                'Create a dedicated AI voice agent for your restaurant',
                `Use the ${VOICE_OPTIONS.find((v) => v.voiceId === selectedVoiceId)?.name ?? 'selected'} voice for all calls`,
                'Assign a real phone number from the shared pool',
                'Upload your restaurant info and opening hours as a knowledge base',
                'Enable 24/7 automated phone reservations immediately',
              ].map((item) => (
                <div key={item} className="flex gap-2.5 items-start">
                  <CheckCircle2 className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                  <span className="text-[var(--color-text-secondary)]">{item}</span>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] flex gap-2.5">
              <MapPin className="h-4 w-4 text-[var(--color-text-muted)] shrink-0 mt-0.5" />
              <p className="text-xs text-[var(--color-text-muted)]">
                Share the assigned number on your Google Business profile and website so customers
                can reach the agent. You can always deprovision from the dashboard.
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button variant="outline" onClick={() => setStep(3)} disabled={isPending}>
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <Button
                onClick={() => onActivate(selectedVoiceId)}
                disabled={isPending}
                className="bg-purple-600 hover:bg-purple-500 text-white"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Activating…
                  </>
                ) : (
                  <>
                    <Phone className="h-4 w-4 mr-2" />
                    Activate SheAnswers
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ── Agent Settings Card ─────────────────────────────────────────

const MOOD_OPTIONS = [
  { value: 'professional', label: 'Professional' },
  { value: 'cheerful',     label: 'Cheerful' },
  { value: 'calm',         label: 'Calm' },
  { value: 'warm',         label: 'Warm' },
  { value: 'energetic',    label: 'Energetic' },
]

function AgentSettingsCard() {
  const { data: config, isLoading } = useAgentConfig(true)
  const update = useUpdateAgentConfig()

  const [greeting, setGreeting] = useState('')
  const [selectedVoice, setSelectedVoice] = useState('')
  const [selectedMood, setSelectedMood] = useState('professional')
  const [previewLoading, setPreviewLoading] = useState<string | null>(null)
  const [previewPlaying, setPreviewPlaying] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)

  // Populate form once config loads
  if (config && !initialized) {
    setGreeting(config.firstMessage)
    setSelectedVoice(config.voiceId)
    setSelectedMood(config.mood ?? 'professional')
    setInitialized(true)
  }

  function handleSave() {
    const patch: { firstMessage?: string; voiceId?: string; mood?: string } = {}
    if (greeting !== config?.firstMessage) patch.firstMessage = greeting
    if (selectedVoice !== config?.voiceId) patch.voiceId = selectedVoice
    if (selectedMood !== config?.mood) patch.mood = selectedMood
    if (Object.keys(patch).length === 0) {
      return
    }
    update.mutate(patch)
  }

  return (
    <Card>
      <CardHeader className="pb-3 border-b border-[var(--color-border-subtle)]">
        <CardTitle className="text-base flex items-center gap-2">
          <Zap className="h-4 w-4 text-purple-400" />
          Agent Settings
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-5 space-y-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-muted)]" />
          </div>
        ) : (
          <>
            {/* Greeting */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Greeting
              </label>
              <textarea
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-primary)] resize-none focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                placeholder="Hello! You've reached…"
              />
              <p className="text-xs text-[var(--color-text-muted)]">
                The first thing callers hear when they call.
              </p>
            </div>

            {/* Mood */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Mood
              </label>
              <div className="flex flex-wrap gap-2">
                {MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => setSelectedMood(m.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      selectedMood === m.value
                        ? 'bg-purple-600 border-purple-600 text-white'
                        : 'border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:border-purple-500/50 hover:text-purple-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--color-text-muted)]">
                Shapes the personality and tone of every call.
              </p>
            </div>

            {/* Voice */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Voice
              </label>
              <div className="grid grid-cols-1 gap-2">
                {VOICE_OPTIONS.map((v) => {
                  const isSelected = selectedVoice === v.voiceId
                  const isPlaying = previewPlaying === v.voiceId
                  const isLoadingVoice = previewLoading === v.voiceId
                  return (
                    <button
                      key={v.voiceId}
                      onClick={() => setSelectedVoice(v.voiceId)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                        isSelected
                          ? 'border-purple-500/50 bg-purple-500/10'
                          : 'border-[var(--color-border-subtle)] hover:border-purple-500/30'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[var(--color-text-primary)]">{v.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400">{v.tag}</span>
                          <span className="text-[10px] text-[var(--color-text-muted)]">{v.accent} · {v.gender}</span>
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">{v.description}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          playVoicePreview(v.voiceId, previewPlaying, setPreviewLoading, setPreviewPlaying)
                        }}
                        className="shrink-0 p-1.5 rounded-md hover:bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-purple-400 transition-colors"
                        title={isPlaying ? 'Stop preview' : 'Play preview'}
                      >
                        {isLoadingVoice ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isPlaying ? (
                          <SoundWave />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </button>
                  )
                })}
              </div>
            </div>

            <Button
              onClick={handleSave}
              disabled={update.isPending}
              className="bg-purple-600 hover:bg-purple-500 text-white w-full"
              size="sm"
            >
              {update.isPending ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</>
              ) : (
                'Save Changes'
              )}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ── Test Agent Widget ───────────────────────────────────────────

type CallState = 'idle' | 'connecting' | 'connected' | 'error'
type AgentMode = 'listening' | 'speaking'

function TestAgentWidget({ agentId }: { agentId: string }) {
  const [callState, setCallState] = useState<CallState>('idle')
  const [agentMode, setAgentMode] = useState<AgentMode>('listening')
  const [transcript, setTranscript] = useState<{ role: 'agent' | 'user'; text: string }[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const convRef = useRef<Awaited<ReturnType<typeof Conversation.startSession>> | null>(null)

  const startCall = useCallback(async () => {
    setCallState('connecting')
    setErrorMsg(null)
    setTranscript([])
    try {
      const token = storage.getToken()
      const res = await fetch(`${STRAPI_URL}/api/she-answers/signed-url`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      const json = await res.json()
      const signedUrl = json?.data?.signed_url
      if (!signedUrl) throw new Error('Could not get session URL')

      const conv = await Conversation.startSession({
        signedUrl,
        onConnect: () => setCallState('connected'),
        onDisconnect: () => { setCallState('idle'); convRef.current = null },
        onModeChange: ({ mode }) => setAgentMode(mode as AgentMode),
        onMessage: ({ message, source }: { message: string; source: 'user' | 'ai' }) => {
          setTranscript((prev) => [...prev, { role: source === 'ai' ? 'agent' : 'user', text: message }])
        },
        onError: (msg: string) => {
          setErrorMsg(msg)
          setCallState('error')
        },
      })
      convRef.current = conv
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Failed to start session')
      setCallState('error')
    }
  }, [agentId])

  const stopCall = useCallback(async () => {
    await convRef.current?.endSession()
    convRef.current = null
    setCallState('idle')
  }, [])

  return (
    <Card className="border-purple-500/20">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Mic className="h-4 w-4 text-purple-400" />
          Test Agent (Browser)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-[var(--color-text-muted)]">
          Talk to your agent directly from the browser — no phone call or credits needed.
        </p>

        {/* Status + controls */}
        <div className="flex items-center gap-3">
          {callState === 'idle' || callState === 'error' ? (
            <Button
              onClick={startCall}
              className="bg-purple-600 hover:bg-purple-500 text-white"
              size="sm"
            >
              <Mic className="h-3.5 w-3.5 mr-1.5" />
              Start Test Call
            </Button>
          ) : callState === 'connecting' ? (
            <Button disabled size="sm" className="bg-purple-600/60 text-white">
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              Connecting…
            </Button>
          ) : (
            <>
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20">
                {agentMode === 'speaking' ? (
                  <>
                    <SoundWave />
                    <span className="text-xs text-purple-400 font-medium">Agent speaking</span>
                  </>
                ) : (
                  <>
                    <span className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />
                    <span className="text-xs text-green-400 font-medium">Listening</span>
                  </>
                )}
              </div>
              <Button
                onClick={stopCall}
                variant="outline"
                size="sm"
                className="text-red-400 border-red-500/30 hover:border-red-500/50"
              >
                <MicOff className="h-3.5 w-3.5 mr-1.5" />
                End Call
              </Button>
            </>
          )}
        </div>

        {errorMsg && (
          <p className="text-xs text-red-400">{errorMsg}</p>
        )}

        {/* Live transcript */}
        {transcript.length > 0 && (
          <div className="space-y-2 max-h-48 overflow-y-auto pt-1">
            {transcript.map((msg, i) => (
              <div key={i} className={`flex gap-2 ${msg.role === 'agent' ? '' : 'flex-row-reverse'}`}>
                <div className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${
                  msg.role === 'agent' ? 'bg-purple-500/20' : 'bg-[var(--color-bg-elevated)]'
                }`}>
                  {msg.role === 'agent'
                    ? <Bot className="h-3.5 w-3.5 text-purple-400" />
                    : <User className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
                  }
                </div>
                <div className={`max-w-[80%] rounded-lg px-3 py-1.5 text-xs ${
                  msg.role === 'agent'
                    ? 'bg-purple-500/10 text-[var(--color-text-primary)]'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                }`}>
                  {msg.text}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ── Sub-components ─────────────────────────────────────────────

function PhoneNumberCard({
  phoneNumber,
  onSync,
  onDeprovision,
  isSyncing,
  isDeprovisioning,
}: {
  phoneNumber: string
  onSync: () => void
  onDeprovision: () => void
  isSyncing: boolean
  isDeprovisioning: boolean
}) {
  const [copied, setCopied] = useState(false)

  function copyPhone() {
    navigator.clipboard.writeText(phoneNumber)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Card className="border-purple-500/30 bg-purple-500/5">
      <CardContent className="pt-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-purple-400 mb-1">
              Your SheAnswers Number
            </p>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold text-[var(--color-text-primary)] tracking-wide">
                {phoneNumber}
              </span>
              <button
                onClick={copyPhone}
                className="p-1.5 rounded-md hover:bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                title="Copy number"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-green-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Add this number to your Google listing, website, and social profiles.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-500/10 border border-green-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
              <span className="text-xs font-medium text-green-400">Active</span>
            </div>
          </div>
        </div>

        <div className="flex gap-2 mt-4 pt-4 border-t border-[var(--color-border-subtle)]">
          <Button
            variant="outline"
            size="sm"
            onClick={onSync}
            disabled={isSyncing}
          >
            {isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            )}
            Sync Knowledge Base
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onDeprovision}
            disabled={isDeprovisioning}
            className="text-red-400 hover:text-red-300 border-red-500/30 hover:border-red-500/50"
          >
            {isDeprovisioning ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <PowerOff className="h-3.5 w-3.5 mr-1.5" />
            )}
            Disable
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ConversationRow({ convo }: { convo: SheAnswersConversation }) {
  const [open, setOpen] = useState(false)
  const { data: detail, isLoading } = useSheAnswersConversation(
    open ? convo.conversation_id : null,
  )

  const successful = convo.call_successful === 'success' || convo.call_successful === 'true'

  return (
    <div className="border border-[var(--color-border-subtle)] rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 p-3 hover:bg-[var(--color-bg-elevated)] transition-colors text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
              successful ? 'bg-green-500/10' : 'bg-red-500/10'
            }`}
          >
            <Phone
              className={`h-4 w-4 ${successful ? 'text-green-400' : 'text-red-400'}`}
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
              {formatTimestamp(convo.start_time_unix_secs)}
            </p>
            <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)]">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDuration(convo.call_duration_secs)}
              </span>
              <span
                className={`capitalize ${
                  successful ? 'text-green-400' : 'text-red-400'
                }`}
              >
                {successful ? 'Successful' : 'Unsuccessful'}
              </span>
            </div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-subtle)] p-3 space-y-2">
          {isLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-muted)]" />
            </div>
          ) : detail?.transcript && detail.transcript.length > 0 ? (
            detail.transcript.map((msg, i) => (
              <div
                key={i}
                className={`flex gap-2 ${msg.role === 'agent' ? '' : 'flex-row-reverse'}`}
              >
                <div
                  className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                    msg.role === 'agent' ? 'bg-purple-500/20' : 'bg-[var(--color-bg-elevated)]'
                  }`}
                >
                  {msg.role === 'agent' ? (
                    <Bot className="h-3.5 w-3.5 text-purple-400" />
                  ) : (
                    <User className="h-3.5 w-3.5 text-[var(--color-text-muted)]" />
                  )}
                </div>
                <div
                  className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                    msg.role === 'agent'
                      ? 'bg-purple-500/10 text-[var(--color-text-primary)]'
                      : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                  }`}
                >
                  {msg.message}
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-[var(--color-text-muted)] text-center py-2">
              No transcript available.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function ConversationsList({ agentId }: { agentId: string }) {
  const { data, isLoading } = useSheAnswersConversations(!!agentId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-purple-400" />
          Call History
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-muted)]" />
          </div>
        ) : !data?.conversations || data.conversations.length === 0 ? (
          <div className="text-center py-8">
            <Phone className="h-8 w-8 text-[var(--color-text-muted)] mx-auto mb-2 opacity-40" />
            <p className="text-sm text-[var(--color-text-muted)]">No calls yet.</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Calls will appear here once customers start calling.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.conversations.map((convo) => (
              <ConversationRow key={convo.conversation_id} convo={convo} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ── Main Page ──────────────────────────────────────────────────

export default function SheAnswersPage() {
  const { data: restaurantRes, isLoading: isLoadingRestaurant } = useMyRestaurant()
  const restaurant = Array.isArray((restaurantRes as any)?.data)
    ? (restaurantRes as any).data[0]
    : null

  const isProvisioned = !!restaurant?.elevenlabsAgentId
  const phoneNumber = restaurant?.sheAnswersPhoneNumber

  const provision = useProvisionSheAnswers()
  const deprovision = useDeprovisionSheAnswers()
  const sync = useSyncSheAnswers()

  const [confirmDeprovision, setConfirmDeprovision] = useState(false)

  function handleDeprovision() {
    if (!confirmDeprovision) {
      setConfirmDeprovision(true)
      setTimeout(() => setConfirmDeprovision(false), 4000)
      return
    }
    deprovision.mutate()
    setConfirmDeprovision(false)
  }

  return (
    <div>
      <PageHeader title="SheAnswers" description="AI voice agent for phone reservations" />

      <div className="max-w-2xl space-y-4">
        {/* Loading state */}
        {isLoadingRestaurant && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-muted)]" />
          </div>
        )}

        {/* Not provisioned — activation wizard */}
        {!isLoadingRestaurant && !isProvisioned && (
          <ActivationWizard
            onActivate={(voiceId) => provision.mutate(voiceId)}
            isPending={provision.isPending}
          />
        )}

        {/* Provisioned — phone number + actions */}
        {!isLoadingRestaurant && isProvisioned && phoneNumber && (
          <PhoneNumberCard
            phoneNumber={phoneNumber}
            onSync={() => sync.mutate()}
            onDeprovision={handleDeprovision}
            isSyncing={sync.isPending}
            isDeprovisioning={deprovision.isPending}
          />
        )}

        {/* Deprovision confirmation hint */}
        {confirmDeprovision && (
          <p className="text-xs text-red-400 text-center -mt-2">
            Click "Disable" again to confirm — this will release your phone number.
          </p>
        )}

        {/* Agent settings — greeting, voice, mood */}
        {!isLoadingRestaurant && isProvisioned && restaurant?.elevenlabsAgentId && (
          <AgentSettingsCard />
        )}

        {/* Test Agent widget — only when provisioned */}
        {!isLoadingRestaurant && isProvisioned && restaurant?.elevenlabsAgentId && (
          <TestAgentWidget agentId={restaurant.elevenlabsAgentId} />
        )}

        {/* Conversations list — only when provisioned */}
        {!isLoadingRestaurant && isProvisioned && restaurant?.elevenlabsAgentId && (
          <ConversationsList agentId={restaurant.elevenlabsAgentId} />
        )}
      </div>
    </div>
  )
}
