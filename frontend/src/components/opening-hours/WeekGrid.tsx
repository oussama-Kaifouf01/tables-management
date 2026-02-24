import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import type { OpeningHour } from '@/lib/types/openingHour'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { fadeInUp } from '@/lib/motion'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

interface WeekGridProps {
  hours: OpeningHour[]
  onSlotClick: (day: number) => void
  onEditHour: (hour: OpeningHour) => void
}

function formatHHMM(val: number): string {
  const h = Math.floor(val / 100)
  const m = val % 100
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function WeekGrid({ hours, onSlotClick, onEditHour }: WeekGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
      {DAYS.map((day, idx) => {
        const dayNum = idx + 1
        const dayHours = hours.filter((h) => h.day === dayNum && !h.special)
        return (
          <motion.div key={day} {...fadeInUp} className="rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] p-3">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{day}</h3>
              <Button variant="ghost" size="icon-sm" onClick={() => onSlotClick(dayNum)}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
            {dayHours.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)] text-center py-4">Closed</p>
            ) : (
              <div className="space-y-2">
                {dayHours.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => onEditHour(h)}
                    className="w-full p-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] hover:bg-[var(--color-bg-overlay)] transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <Badge variant={h.mode === 'restaurant' ? 'amber' : 'blue'}>
                        {h.mode}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-primary)] font-medium">
                      {formatHHMM(h.open)} — {formatHHMM(h.close)}
                    </p>
                    {h.maxBookings > 0 && (
                      <p className="text-[10px] text-[var(--color-text-muted)]">Max {h.maxBookings} bookings</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )
      })}
    </div>
  )
}
