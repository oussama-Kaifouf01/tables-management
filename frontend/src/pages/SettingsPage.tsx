import { useState } from 'react'
import { motion } from 'framer-motion'
import { Building2, Key, Bell, Copy, Trash2, Plus, Eye, EyeOff } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { fadeInUp } from '@/lib/motion'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

type SettingsTab = 'profile' | 'api-keys' | 'notifications'

const tabs: Array<{ id: SettingsTab; label: string; icon: React.ElementType }> = [
  { id: 'profile', label: 'Profile', icon: Building2 },
  { id: 'api-keys', label: 'API Keys', icon: Key },
  { id: 'notifications', label: 'Notifications', icon: Bell },
]

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile')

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
          {activeTab === 'profile' && <ProfileTab />}
          {activeTab === 'api-keys' && <ApiKeysTab />}
          {activeTab === 'notifications' && <NotificationsTab />}
        </div>
      </div>
    </div>
  )
}

function ProfileTab() {
  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader>
          <CardTitle>Restaurant Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-4">
            <Input label="Restaurant Name" placeholder="Your Restaurant" defaultValue="" />
            <Input label="Email" type="email" placeholder="contact@restaurant.com" />
            <Input label="Phone" placeholder="+1 234 567 890" />
            <Input label="Language" placeholder="en" />

            <div className="border-t border-[var(--color-border-subtle)] pt-4">
              <h4 className="text-sm font-medium text-[var(--color-text-secondary)] mb-3">Address</h4>
              <div className="space-y-3">
                <Input label="Address Line 1" placeholder="Street address" />
                <Input label="Address Line 2" placeholder="Suite, floor, etc." />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="City" placeholder="City" />
                  <Input label="Postal Code" placeholder="12345" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Country" placeholder="Country" />
                  <Input label="Country Code" placeholder="US" />
                </div>
              </div>
            </div>

            <Button type="button" onClick={() => toast.success('Profile saved')}>
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  )
}

function ApiKeysTab() {
  const [keys] = useState([
    { id: 1, hash: '••••••••pZN', active: true, createdAt: '2025-12-01' },
    { id: 2, hash: '••••••••xK4', active: false, createdAt: '2025-06-15' },
  ])

  return (
    <motion.div {...fadeInUp} className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>API Keys</CardTitle>
          <Button size="sm" onClick={() => toast.success('Key generated')}>
            <Plus className="h-3.5 w-3.5" /> Generate Key
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {keys.map((key) => (
              <div
                key={key.id}
                className="flex items-center gap-3 p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]"
              >
                <code className="flex-1 text-sm font-mono text-[var(--color-text-primary)]">
                  {key.hash}
                </code>
                <Badge variant={key.active ? 'green' : 'default'}>
                  {key.active ? 'Active' : 'Inactive'}
                </Badge>
                <span className="text-xs text-[var(--color-text-muted)]">{key.createdAt}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    navigator.clipboard.writeText(key.hash)
                    toast.success('Copied to clipboard')
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon-sm">
                  <Trash2 className="h-3.5 w-3.5 text-[var(--color-accent-red)]" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

function NotificationsTab() {
  const [emailOnBooking, setEmailOnBooking] = useState(true)
  const [smsOnChange, setSmsOnChange] = useState(false)

  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <label className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  Email on new booking request
                </p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Receive an email when a new booking request is submitted
                </p>
              </div>
              <input
                type="checkbox"
                checked={emailOnBooking}
                onChange={(e) => setEmailOnBooking(e.target.checked)}
                className="accent-[var(--color-accent-amber)] h-4 w-4"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  SMS on booking changes
                </p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Get a text message when bookings are modified or canceled
                </p>
              </div>
              <input
                type="checkbox"
                checked={smsOnChange}
                onChange={(e) => setSmsOnChange(e.target.checked)}
                className="accent-[var(--color-accent-amber)] h-4 w-4"
              />
            </label>

            <Button onClick={() => toast.success('Preferences saved')}>
              Save Preferences
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
