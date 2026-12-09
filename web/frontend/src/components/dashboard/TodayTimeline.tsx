import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useRef } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, UtensilsCrossed } from 'lucide-react'
import type { Booking } from '@/lib/types/booking'
import { STATUS_CONFIG } from '@/lib/utils/booking'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { fadeInUp } from '@/lib/motion'

interface TodayTimelineProps {
  bookings: Booking[]
  onBookingClick: (documentId: string) => void
  onWalkIn?: () => void
}

export function TodayTimeline({ bookings, onBookingClick, onWalkIn }: TodayTimelineProps) {
  useUiLanguage()

  const scrollRef = useRef<HTMLDivElement>(null)

  const scroll = (dir: number) => {
    scrollRef.current?.scrollBy({ left: dir * 300, behavior: 'smooth' })
  }

  const hours = Array.from({ length: 15 }, (_, i) => i + 8)

  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{translateUi("Today's Timeline")}</CardTitle>
          <div className="flex items-center gap-2">
            {onWalkIn && (
              <Button variant="secondary" size="sm" onClick={onWalkIn}>
                <UtensilsCrossed className="h-3.5 w-3.5" />
                {translateUi("Walk-in")}</Button>
            )}
            <div className="flex gap-1">
              <Button variant="ghost" size="icon-sm" onClick={() => scroll(-1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => scroll(1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div ref={scrollRef} className="overflow-x-auto pb-2 scrollbar-none">
            <div className="flex gap-1 min-w-max">
              {hours.map((hour) => {
                const hourStr = String(hour).padStart(2, '0')
                const hourBookings = bookings.filter((b) => b.time.startsWith(hourStr))
                return (
                  <div key={hour} className="flex flex-col items-center gap-1.5 min-w-[60px]">
                    <span className="text-xs text-[var(--color-text-muted)]">{hourStr}:00</span>
                    <div className="flex flex-col gap-1">
                      {hourBookings.length === 0 ? (
                        <div className="h-8 w-12 rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border-subtle)]" />
                      ) : (
                        hourBookings.map((b) => {
                          const cfg = STATUS_CONFIG[b.status]
                          return (
                            <button
                              key={b.documentId}
                              onClick={() => onBookingClick(b.documentId)}
                              className={`h-8 px-2 rounded-[var(--radius-sm)] text-[10px] font-medium truncate max-w-[80px] ${cfg.color} ${cfg.textColor} hover:opacity-80 transition-opacity cursor-pointer`}
                              title={translateUi("{{value0}} - {{value1}}p", { value0: b.guest?.name ?? translateUi("Walk-in"), value1: b.people })}
                            >
                              {b.guest?.name?.split(' ')[0] ?? translateUi("Walk-in")}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
