import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { format } from 'date-fns'
import { Plus, List, Clock, Calendar, Search, Filter } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { BookingCard } from '@/components/bookings/BookingCard'
import { BookingTimeline } from '@/components/bookings/BookingTimeline'
import { BookingForm } from '@/components/bookings/BookingForm'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { useBookings } from '@/lib/queries/useBookings'
import { useAreas } from '@/lib/queries/useAreas'
import { useAppStore } from '@/lib/store/useAppStore'
import { useDebounce } from '@/hooks/useDebounce'
import { staggerContainer, fadeInUp } from '@/lib/motion'
import type { BookingStatus } from '@/lib/types/booking'

type ViewMode = 'list' | 'timeline' | 'calendar'

export default function BookingsPage() {
  const navigate = useNavigate()
  const { activeDate } = useAppStore()
  const [view, setView] = useState<ViewMode>('list')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<BookingStatus[]>([])
  const [showForm, setShowForm] = useState(false)
  const debouncedSearch = useDebounce(search)
  const dateStr = format(activeDate, 'yyyy-MM-dd')

  const { data: bookingsResp, isLoading } = useBookings({
    date: dateStr,
    search: debouncedSearch || undefined,
    status: statusFilter.length ? statusFilter : undefined,
  })
  const { data: areasResp } = useAreas()

  const bookings = bookingsResp?.data ?? []
  const areas = areasResp?.data ?? []

  const viewButtons: Array<{ mode: ViewMode; icon: React.ElementType; label: string }> = [
    { mode: 'list', icon: List, label: 'List' },
    { mode: 'timeline', icon: Clock, label: 'Timeline' },
    { mode: 'calendar', icon: Calendar, label: 'Calendar' },
  ]

  // Calendar view data
  const calendarDays = useMemo(() => {
    if (view !== 'calendar') return []
    const start = new Date(activeDate.getFullYear(), activeDate.getMonth(), 1)
    const end = new Date(activeDate.getFullYear(), activeDate.getMonth() + 1, 0)
    const days = []
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      days.push(new Date(d))
    }
    return days
  }, [activeDate, view])

  return (
    <div>
      <PageHeader
        title="Bookings"
        description={`${format(activeDate, 'EEEE, MMMM d')} — ${bookings.length} reservations`}
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" /> New Booking
          </Button>
        }
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <div className="flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-1">
          {viewButtons.map(({ mode, icon: Icon, label }) => (
            <button
              key={mode}
              onClick={() => setView(mode)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium transition-colors cursor-pointer ${
                view === mode
                  ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 max-w-xs">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
            <input
              placeholder="Search guests..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} variant="rectangular" height={72} />
          ))}
        </div>
      ) : view === 'list' ? (
        bookings.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Calendar className="h-12 w-12 text-[var(--color-text-muted)] mb-4" />
            <p className="text-[var(--color-text-secondary)] mb-1">No bookings found</p>
            <p className="text-sm text-[var(--color-text-muted)]">Try changing the date or filters</p>
          </div>
        ) : (
          <motion.div variants={staggerContainer} initial="initial" animate="animate" className="space-y-2">
            {bookings.map((b) => (
              <BookingCard key={b.id} booking={b} onClick={() => navigate(`/bookings/${b.id}`)} />
            ))}
          </motion.div>
        )
      ) : view === 'timeline' ? (
        <BookingTimeline bookings={bookings} areas={areas} onBookingClick={(id) => navigate(`/bookings/${id}`)} />
      ) : (
        <div className="grid grid-cols-7 gap-1">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="text-center text-xs text-[var(--color-text-muted)] py-2">{d}</div>
          ))}
          {calendarDays.map((day) => (
            <button
              key={day.toISOString()}
              onClick={() => useAppStore.getState().setActiveDate(day)}
              className="aspect-square rounded-[var(--radius-md)] p-2 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] transition-colors flex flex-col items-center cursor-pointer"
            >
              <span>{day.getDate()}</span>
            </button>
          ))}
        </div>
      )}

      <BookingForm open={showForm} onClose={() => setShowForm(false)} />
    </div>
  )
}
