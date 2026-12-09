import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarDays, Users, UtensilsCrossed, Clock } from 'lucide-react'
import { AreaChart, Area, ResponsiveContainer } from 'recharts'
import { Card } from '@/components/ui/Card'
import { staggerContainer, fadeInUp } from '@/lib/motion'

interface StatCardProps {
  label: string
  value: number
  icon: React.ElementType
  color: string
  sparkData?: number[]
}

function AnimatedNumber({ value }: { value: number }) {
  useUiLanguage()

  const [display, setDisplay] = useState(0)
  useEffect(() => {
    const duration = 600
    const start = performance.now()
    const from = display
    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(from + (value - from) * eased))
      if (progress < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }, [value])
  return <span>{display}</span>
}

function StatCard({ label, value, icon: Icon, color, sparkData }: StatCardProps) {
  useUiLanguage()

  const chartData = (sparkData ?? [3, 5, 2, 8, 4, 7, 6]).map((v, i) => ({ i, v }))
  return (
    <motion.div variants={fadeInUp}>
      <Card className="relative overflow-hidden">
        <div className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className={`flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)]`} style={{ backgroundColor: `${color}20` }}>
              <Icon className="h-5 w-5" style={{ color }} />
            </div>
          </div>
          <div className="font-display text-3xl font-bold text-[var(--color-text-primary)]">
            <AnimatedNumber value={value} />
          </div>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1">{label}</p>
        </div>
        <div className="absolute bottom-0 right-0 w-24 h-12 opacity-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id={`grad-${label}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.4} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area type="monotone" dataKey="v" stroke={color} fill={`url(#grad-${label})`} strokeWidth={1.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </motion.div>
  )
}

interface StatsRowProps {
  totalBookings: number
  totalGuests: number
  occupiedTables: number
  pendingRequests: number
}

export function StatsRow({ totalBookings, totalGuests, occupiedTables, pendingRequests }: StatsRowProps) {
  useUiLanguage()

  return (
    <motion.div
      variants={staggerContainer}
      initial="initial"
      animate="animate"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6"
    >
      <StatCard label={translateUi("Today's Bookings")} value={totalBookings} icon={CalendarDays} color="#e8a838" />
      <StatCard label={translateUi("Guests Expected")} value={totalGuests} icon={Users} color="#7a9e7e" />
      <StatCard label={translateUi("Tables Occupied")} value={occupiedTables} icon={UtensilsCrossed} color="#9b7fe8" />
      <StatCard label={translateUi("Pending Requests")} value={pendingRequests} icon={Clock} color="#c0614a" />
    </motion.div>
  )
}
