import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Building2, Sparkles, Key, Bell, Phone, Globe, ShoppingCart, Info, Copy, Trash2, Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Tooltip } from '@/components/ui/Tooltip'
import { fadeInUp } from '@/lib/motion'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useMyRestaurant, useUpdateRestaurant } from '@/lib/queries/useRestaurants'
import { useApiKeys, useGenerateApiKey, useRevokeApiKey } from '@/lib/queries/useApiKeys'
import { useAppStore } from '@/lib/store/useAppStore'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'

type SettingsTab = 'identity' | 'features' | 'api-keys' | 'notifications'

const tabs: Array<{ id: SettingsTab; label: string; icon: React.ElementType }> = [
  { id: 'identity', label: 'Restaurant', icon: Building2 },
  { id: 'features', label: 'Features', icon: Sparkles },
  { id: 'api-keys', label: 'API Keys', icon: Key },
  { id: 'notifications', label: 'Notifications', icon: Bell },
]

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('identity')

  return (
    <div>
      <PageHeader title="Settings" description="Restaurant profile and configuration" />
      <div className="flex gap-6">
        <nav className="w-48 shrink-0 space-y-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={cn(
                'flex items-center gap-2 w-full rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer',
                activeTab === id
                  ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
        <div className="flex-1 max-w-2xl">
          {activeTab === 'identity' && <IdentityTab />}
          {activeTab === 'features' && <FeaturesTab />}
          {activeTab === 'api-keys' && <ApiKeysTab />}
          {activeTab === 'notifications' && <NotificationsTab />}
        </div>
      </div>
    </div>
  )
}

// ─── Identity Tab ──────────────────────────────────────────────────────────────

const identitySchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().optional(),
  languageCode: z.string().optional(),
  address1: z.string().optional(),
  address2: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  countryCode: z.string().optional(),
})
type IdentityForm = z.infer<typeof identitySchema>

function IdentityTab() {
  const { data: resp, isLoading } = useMyRestaurant()
  const updateRestaurant = useUpdateRestaurant()
  const restaurant = Array.isArray((resp as any)?.data) ? (resp as any).data[0] : null

  const form = useForm<IdentityForm>({
    resolver: zodResolver(identitySchema) as any,
    defaultValues: {
      name: '', email: '', phone: '', languageCode: '',
      address1: '', address2: '', city: '', postalCode: '', country: '', countryCode: '',
    },
  })

  useEffect(() => {
    if (restaurant) {
      form.reset({
        name: restaurant.name ?? '',
        email: restaurant.email ?? '',
        phone: restaurant.phone ?? '',
        languageCode: restaurant.languageCode ?? '',
        address1: restaurant.address?.address1 ?? '',
        address2: restaurant.address?.address2 ?? '',
        city: restaurant.address?.city ?? '',
        postalCode: restaurant.address?.postalCode ? String(restaurant.address.postalCode) : '',
        country: restaurant.address?.country ?? '',
        countryCode: restaurant.address?.countryCode ?? '',
      })
    }
  }, [restaurant?.documentId])

  const onSubmit = (data: IdentityForm) => {
    if (!restaurant) return
    updateRestaurant.mutate({
      documentId: restaurant.documentId,
      name: data.name,
      email: data.email || undefined,
      phone: data.phone || undefined,
      languageCode: data.languageCode || undefined,
      address: {
        address1: data.address1 || undefined,
        address2: data.address2 || undefined,
        city: data.city || undefined,
        postalCode: data.postalCode || undefined,
        country: data.country || undefined,
        countryCode: data.countryCode || undefined,
      },
    } as any, {
      onSuccess: () => toast.success('Restaurant profile saved'),
    })
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-10 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader><CardTitle>Restaurant Identity</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <Input label="Restaurant Name" error={form.formState.errors.name?.message} {...form.register('name')} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Email" type="email" placeholder="contact@restaurant.com" {...form.register('email')} />
              <Input label="Phone" placeholder="+1 234 567 890" {...form.register('phone')} />
            </div>
            <Input label="Language Code" placeholder="en" {...form.register('languageCode')} />
            <div className="border-t border-[var(--color-border-subtle)] pt-4">
              <h4 className="text-sm font-medium text-[var(--color-text-secondary)] mb-3">Address</h4>
              <div className="space-y-3">
                <Input label="Address Line 1" placeholder="Street address" {...form.register('address1')} />
                <Input label="Address Line 2" placeholder="Suite, floor, etc." {...form.register('address2')} />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="City" placeholder="City" {...form.register('city')} />
                  <Input label="Postal Code" placeholder="12345" {...form.register('postalCode')} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Country" placeholder="United States" {...form.register('country')} />
                  <Input label="Country Code" placeholder="US" {...form.register('countryCode')} />
                </div>
              </div>
            </div>
            <Button type="submit" loading={updateRestaurant.isPending}>Save Changes</Button>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ─── Features Tab ──────────────────────────────────────────────────────────────

interface FeatureToggleProps {
  icon: React.ElementType
  iconColor: string
  iconBg: string
  name: string
  description: string
  tooltip: string
  badge?: string
  enabled: boolean
  onToggle: () => void
}

function FeatureToggle({ icon: Icon, iconColor, iconBg, name, description, tooltip, badge, enabled, onToggle }: FeatureToggleProps) {
  return (
    <div className={cn(
      'flex items-center gap-4 p-4 rounded-[var(--radius-lg)] border transition-all',
      enabled
        ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]'
        : 'border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]',
    )}>
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] ${iconBg}`}>
        <Icon className={`h-5 w-5 ${iconColor}`} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-sm font-semibold text-[var(--color-text-primary)]">{name}</span>
          {badge && (
            <span className="px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide rounded bg-[var(--color-accent-amber)] text-[#1a1714]">{badge}</span>
          )}
          <Tooltip content={tooltip} side="right" className="whitespace-normal w-72 max-w-sm text-left">
            <Info className="h-3.5 w-3.5 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] cursor-default" />
          </Tooltip>
        </div>
        <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{description}</p>
      </div>
      <button
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${enabled ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-bg-base)]'}`}
      >
        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </div>
  )
}

function FeaturesTab() {
  const { data: resp, isLoading } = useMyRestaurant()
  const updateRestaurant = useUpdateRestaurant()
  const restaurant = Array.isArray((resp as any)?.data) ? (resp as any).data[0] : null

  const [sheAnswers, setSheAnswers] = useState(false)
  const [customerPage, setCustomerPage] = useState(false)
  const [pos, setPos] = useState(false)

  useEffect(() => {
    if (restaurant) {
      setSheAnswers(restaurant.featureSheAnswers ?? false)
      setCustomerPage(restaurant.featureCustomerPage ?? false)
      setPos(restaurant.featurePOS ?? false)
    }
  }, [restaurant?.documentId])

  const save = () => {
    if (!restaurant) return
    updateRestaurant.mutate({
      documentId: restaurant.documentId,
      featureSheAnswers: sheAnswers,
      featureCustomerPage: customerPage,
      featurePOS: pos,
    } as any, {
      onSuccess: () => {
        useAppStore.getState().setFeatures({ sheAnswers, customerPage, pos })
        toast.success('Feature preferences saved')
      },
    })
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-20 rounded-[var(--radius-lg)] bg-[var(--color-bg-elevated)] animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <motion.div {...fadeInUp} className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Features & Add-ons</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <FeatureToggle
            icon={Phone} iconColor="text-purple-400" iconBg="bg-purple-500/10"
            name="SheAnswers" badge="AI"
            description="AI voice agent that handles reservation calls automatically"
            tooltip="SheAnswers uses ElevenLabs AI voice technology to handle incoming phone reservations on your behalf, answering questions, checking availability, and booking tables 24/7 without any human involvement."
            enabled={sheAnswers} onToggle={() => setSheAnswers((v) => !v)}
          />
          <FeatureToggle
            icon={Globe} iconColor="text-blue-400" iconBg="bg-blue-500/10"
            name="Customer Page"
            description="A public booking page your guests can use to reserve online"
            tooltip="A hosted, branded web page where customers can discover your restaurant, browse availability, and make reservations directly without any third-party platform."
            enabled={customerPage} onToggle={() => setCustomerPage((v) => !v)}
          />
          <FeatureToggle
            icon={ShoppingCart} iconColor="text-green-400" iconBg="bg-green-500/10"
            name="POS System"
            description="Offline-first point-of-sale with menus, orders, and payments"
            tooltip="A full point-of-sale system built into your dashboard. Manage your menu, take table orders, process payments, and keep operating even when offline. Syncs automatically when back online."
            enabled={pos} onToggle={() => setPos((v) => !v)}
          />
        </CardContent>
      </Card>
      <Button onClick={save} loading={updateRestaurant.isPending}>Save Preferences</Button>
    </motion.div>
  )
}

// ─── API Keys Tab ──────────────────────────────────────────────────────────────

function ApiKeysTab() {
  const { data, isLoading } = useApiKeys()
  const generateKey = useGenerateApiKey()
  const revokeKey = useRevokeApiKey()
  const [revealedKey, setRevealedKey] = useState<string | null>(null)

  const keys = (data as any)?.data ?? []

  const handleGenerate = () => {
    generateKey.mutate(undefined, {
      onSuccess: (res: any) => setRevealedKey(res.plainKey),
    })
  }

  return (
    <motion.div {...fadeInUp} className="space-y-4">
      {/* One-time key reveal modal */}
      <Modal open={!!revealedKey} onClose={() => setRevealedKey(null)} title="API Key Generated" size="sm">
        <p className="text-sm text-[var(--color-text-secondary)] mb-3">
          Copy this key now — it will never be shown again.
        </p>
        <div className="flex items-center gap-2 p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-base)] border border-[var(--color-border-default)] mb-4">
          <code className="flex-1 text-sm font-mono text-[var(--color-accent-amber)] break-all">{revealedKey}</code>
          <Button variant="ghost" size="icon-sm" onClick={() => { navigator.clipboard.writeText(revealedKey!); toast.success('Copied!') }}>
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
        <Button onClick={() => setRevealedKey(null)}>Done</Button>
      </Modal>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>API Keys</CardTitle>
          <Button size="sm" loading={generateKey.isPending} onClick={handleGenerate}>
            <Plus className="h-3.5 w-3.5" /> Generate Key
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => <div key={i} className="h-12 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] animate-pulse" />)}
            </div>
          ) : keys.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)] text-center py-4">No API keys yet. Generate one to get started.</p>
          ) : (
            <div className="space-y-3">
              {keys.map((key: any) => (
                <div key={key.documentId} className="flex items-center gap-3 p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]">
                  <code className="flex-1 text-sm font-mono text-[var(--color-text-primary)]">••••••••{key.displaySuffix}</code>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-green-500/10 text-green-400">Active</span>
                  <span className="text-xs text-[var(--color-text-muted)]">{new Date(key.createdAt).toLocaleDateString()}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    loading={revokeKey.isPending}
                    onClick={() => revokeKey.mutate(key.documentId, { onSuccess: () => toast.success('Key revoked') })}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--color-accent-red)]" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ─── Notifications Tab ─────────────────────────────────────────────────────────

function NotificationsTab() {
  const { data: resp } = useMyRestaurant()
  const updateRestaurant = useUpdateRestaurant()
  const restaurant = Array.isArray((resp as any)?.data) ? (resp as any).data[0] : null

  const [emailOnBooking, setEmailOnBooking] = useState(true)
  const [smsOnChange, setSmsOnChange] = useState(false)

  useEffect(() => {
    if (restaurant) {
      setEmailOnBooking(restaurant.notifyEmailOnBooking ?? true)
      setSmsOnChange(restaurant.notifySmsOnChange ?? false)
    }
  }, [restaurant?.documentId])

  const save = () => {
    if (!restaurant) return
    updateRestaurant.mutate({
      documentId: restaurant.documentId,
      notifyEmailOnBooking: emailOnBooking,
      notifySmsOnChange: smsOnChange,
    } as any, {
      onSuccess: () => toast.success('Preferences saved'),
    })
  }

  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader><CardTitle>Notification Preferences</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-4">
            <label className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">Email on new booking request</p>
                <p className="text-xs text-[var(--color-text-muted)]">Receive an email when a new booking request is submitted</p>
              </div>
              <input type="checkbox" checked={emailOnBooking} onChange={(e) => setEmailOnBooking(e.target.checked)} className="accent-[var(--color-accent-amber)] h-4 w-4" />
            </label>
            <label className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">SMS on booking changes</p>
                <p className="text-xs text-[var(--color-text-muted)]">Get a text message when bookings are modified or canceled</p>
              </div>
              <input type="checkbox" checked={smsOnChange} onChange={(e) => setSmsOnChange(e.target.checked)} className="accent-[var(--color-accent-amber)] h-4 w-4" />
            </label>
            <Button onClick={save} loading={updateRestaurant.isPending}>Save Preferences</Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
