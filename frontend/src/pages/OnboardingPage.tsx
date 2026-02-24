import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { UtensilsCrossed, Building2, MapPin, Plus, Trash2, ArrowRight, Check } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useCreateRestaurant } from '@/lib/queries/useRestaurants'
import { useCreateArea } from '@/lib/queries/useAreas'
import { useCreateTable } from '@/lib/queries/useTables'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'

const restaurantSchema = z.object({
  name: z.string().min(1, 'Restaurant name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
})

type RestaurantForm = z.infer<typeof restaurantSchema>

interface TableEntry {
  id: string
  name: string
  seatsMax: number
}

export default function OnboardingPage() {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [restaurantId, setRestaurantId] = useState<number | null>(null)
  const createRestaurant = useCreateRestaurant()
  const createArea = useCreateArea()
  const createTable = useCreateTable()
  const { setRestaurantId: setStoreRestaurantId } = useAppStore()

  // Step 1: Restaurant
  const restaurantForm = useForm<RestaurantForm>({
    resolver: zodResolver(restaurantSchema) as any,
    defaultValues: { name: '', email: '', phone: '', city: '', country: '' },
  })

  // Step 2: Area + Tables
  const [areaName, setAreaName] = useState('Main Dining')
  const [tables, setTables] = useState<TableEntry[]>([
    { id: '1', name: 'T1', seatsMax: 4 },
    { id: '2', name: 'T2', seatsMax: 2 },
  ])
  const [newTableName, setNewTableName] = useState('')
  const [newTableSeats, setNewTableSeats] = useState('4')

  const addTable = () => {
    if (!newTableName.trim()) return
    setTables([...tables, { id: String(Date.now()), name: newTableName, seatsMax: Number(newTableSeats) || 4 }])
    setNewTableName('')
    setNewTableSeats('4')
  }

  const removeTable = (id: string) => {
    setTables(tables.filter((t) => t.id !== id))
  }

  const handleStep1 = async (data: any) => {
    try {
      const result = await createRestaurant.mutateAsync({
        bookosId: `r-${Date.now()}`,
        name: data.name,
        email: data.email || undefined,
        phone: data.phone || undefined,
        address: {
          city: data.city || undefined,
          country: data.country || undefined,
        },
      } as any)
      const id = (result as any).data?.id ?? (result as any).id
      setRestaurantId(id)
      setStoreRestaurantId(id)
      setStep(2)
    } catch {
      // error toast handled by mutation
    }
  }

  const handleStep2 = async () => {
    if (!restaurantId) return
    try {
      const areaResult = await createArea.mutateAsync({
        bookosId: `a-${Date.now()}`,
        name: areaName,
        bookable: true,
        bookableOnline: true,
        bookingPriority: 5,
        restaurant: restaurantId,
      } as any)
      const areaId = (areaResult as any).data?.id ?? (areaResult as any).id

      if (tables.length > 0 && areaId) {
        await Promise.all(
          tables.map((t) =>
            createTable.mutateAsync({
              bookosId: `t-${Date.now()}-${t.id}`,
              name: t.name,
              seatsMin: 1,
              seatsMax: t.seatsMax,
              bookable: true,
              bookableOnline: true,
              bookingPriority: 5,
              type: 'single',
              deleted: false,
              area: areaId,
            } as any),
          ),
        )
      }

      toast.success('Setup complete!')
      navigate('/dashboard')
    } catch {
      // error toasts handled by mutations
    }
  }

  const handleSkip = () => {
    navigate('/dashboard')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-base)] relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(232,168,56,0.06),transparent_70%)]" />

      <div className="relative z-10 w-full max-w-lg px-4">
        {/* Progress */}
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
            step >= 1 ? 'bg-[var(--color-accent-amber)] text-[#1a1714]' : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]'
          }`}>
            {step > 1 ? <Check className="h-4 w-4" /> : '1'}
          </div>
          <div className={`h-px w-12 transition-colors ${step >= 2 ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-border-subtle)]'}`} />
          <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
            step >= 2 ? 'bg-[var(--color-accent-amber)] text-[#1a1714]' : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]'
          }`}>
            2
          </div>
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] as const }}
            >
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-accent-amber-dim)] mb-3">
                    <Building2 className="h-6 w-6 text-[var(--color-accent-amber)]" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Set up your restaurant
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                    Tell us about your establishment
                  </p>
                </div>

                <form onSubmit={restaurantForm.handleSubmit(handleStep1)} className="space-y-4">
                  <Input
                    label="Restaurant Name"
                    placeholder="e.g. The Golden Fork"
                    error={restaurantForm.formState.errors.name?.message}
                    {...restaurantForm.register('name')}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Email"
                      type="email"
                      placeholder="contact@restaurant.com"
                      {...restaurantForm.register('email')}
                    />
                    <Input
                      label="Phone"
                      placeholder="+1 234 567 890"
                      {...restaurantForm.register('phone')}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="City"
                      placeholder="New York"
                      {...restaurantForm.register('city')}
                    />
                    <Input
                      label="Country"
                      placeholder="United States"
                      {...restaurantForm.register('country')}
                    />
                  </div>

                  <Button type="submit" className="w-full" size="lg" loading={createRestaurant.isPending}>
                    Continue <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </form>
              </Card>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] as const }}
            >
              <Card className="p-8">
                <div className="flex flex-col items-center mb-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-accent-green-dim)] mb-3">
                    <MapPin className="h-6 w-6 text-[var(--color-accent-green)]" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--color-text-primary)]">
                    Create your first area & tables
                  </h2>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                    Define a seating area and add tables to it
                  </p>
                </div>

                <div className="space-y-5">
                  <Input
                    label="Area Name"
                    placeholder="e.g. Main Dining, Terrace, Bar"
                    value={areaName}
                    onChange={(e) => setAreaName(e.target.value)}
                  />

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-2">
                      Tables
                    </label>

                    {tables.length > 0 && (
                      <div className="space-y-2 mb-3">
                        {tables.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center gap-3 p-2.5 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]"
                          >
                            <UtensilsCrossed className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
                            <span className="flex-1 text-sm text-[var(--color-text-primary)] font-medium">{t.name}</span>
                            <span className="text-xs text-[var(--color-text-muted)]">{t.seatsMax} seats</span>
                            <button
                              onClick={() => removeTable(t.id)}
                              className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-accent-red)] transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <div className="flex-1">
                        <input
                          placeholder="Table name (e.g. T3)"
                          value={newTableName}
                          onChange={(e) => setNewTableName(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTable())}
                          className="w-full h-9 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
                        />
                      </div>
                      <input
                        type="number"
                        placeholder="Seats"
                        value={newTableSeats}
                        onChange={(e) => setNewTableSeats(e.target.value)}
                        className="w-20 h-9 px-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50 text-center"
                      />
                      <Button variant="secondary" size="sm" onClick={addTable} type="button" className="h-9">
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      variant="ghost"
                      className="flex-1"
                      onClick={handleSkip}
                    >
                      Skip for now
                    </Button>
                    <Button
                      className="flex-1"
                      onClick={handleStep2}
                      loading={createArea.isPending || createTable.isPending}
                      disabled={!areaName.trim()}
                    >
                      Finish setup <Check className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
