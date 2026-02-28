import { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import { format, addDays, subDays, addMonths, subMonths, startOfMonth, endOfMonth, isToday } from 'date-fns'
import { Plus, List, Clock, Calendar, Search, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { BookingCard } from '@/components/bookings/BookingCard'
import { BookingTimeline } from '@/components/bookings/BookingTimeline'
import { BookingForm } from '@/components/bookings/BookingForm'
import { BookingDetailPanel } from '@/components/bookings/BookingDetailPanel'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useBookings } from '@/lib/queries/useBookings'
import { useAreas } from '@/lib/queries/useAreas'
import { useDebounce } from '@/hooks/useDebounce'
import { staggerContainer } from '@/lib/motion'
import type { BookingStatus } from '@/lib/types/booking'

type ViewMode = 'list' | 'timeline' | 'calendar'

const today = new Date()

const inputClass =
  'bg-transparent text-sm text-[var(--color-text-primary)] focus:outline-none'

const datePickerPill =
  'flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] px-3 py-1.5 border border-[var(--color-border-default)] h-9'

const navBtn =
  'flex items-center justify-center h-7 w-7 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)] transition-colors'

export default function BookingsPage() {
  const [view, setView] = useState<ViewMode>('list')
  const [search, setSearch] = useState('')
  const [statusFilter] = useState<BookingStatus[]>([])
  const [showForm, setShowForm] = useState(false)
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null)
  const debouncedSearch = useDebounce(search)

  // ── Per-view date state ─────────────────────────────────────────────────
  const [listFrom, setListFrom] = useState(today)
  const [listTo, setListTo] = useState(addDays(today, 30))
  const [timelineDate, setTimelineDate] = useState(today)
  const [calendarMonth, setCalendarMonth] = useState(startOfMonth(today))

  // ── Query filters derived from view ─────────────────────────────────────
  const bookingFilters = useMemo(() => {
    if (view === 'timeline') {
      return { date: format(timelineDate, 'yyyy-MM-dd') }
    }
    if (view === 'calendar') {
      return {
        dateFrom: format(calendarMonth, 'yyyy-MM-dd'),
        dateTo: format(endOfMonth(calendarMonth), 'yyyy-MM-dd'),
      }
    }
    // list
    return {
      dateFrom: format(listFrom, 'yyyy-MM-dd'),
      dateTo: format(listTo, 'yyyy-MM-dd'),
    }
  }, [view, listFrom, listTo, timelineDate, calendarMonth])

  const { data: bookingsResp, isLoading } = useBookings({
    ...bookingFilters,
    search: debouncedSearch || undefined,
    status: statusFilter.length ? statusFilter : undefined,
  })
  const { data: areasResp } = useAreas()

  const bookings = bookingsResp?.data ?? []
  const areas = areasResp?.data ?? []

  // ── Calendar grid ────────────────────────────────────────────────────────
  const calendarDays = useMemo(() => {
    const first = calendarMonth
    const last = endOfMonth(calendarMonth)
    // Monday-based offset (0=Mon … 6=Sun)
    const offset = (first.getDay() + 6) % 7
    const days: (Date | null)[] = Array(offset).fill(null)
    for (let d = new Date(first); d <= last; d = addDays(d, 1)) {
      days.push(new Date(d))
    }
    // Pad to full weeks
    while (days.length % 7 !== 0) days.push(null)
    return days
  }, [calendarMonth])

  const bookingsByDate = useMemo(() => {
    const map: Record<string, typeof bookings> = {}
    for (const b of bookings) {
      if (!map[b.date]) map[b.date] = []
      map[b.date].push(b)
    }
    return map
  }, [bookings])

  // ── Page description ─────────────────────────────────────────────────────
  const description = useMemo(() => {
    if (view === 'timeline') return `${format(timelineDate, 'EEEE, MMMM d')} — ${bookings.length} reservations`
    if (view === 'calendar') return format(calendarMonth, 'MMMM yyyy')
    const from = format(listFrom, 'MMM d')
    const to = format(listTo, 'MMM d')
    return from === to
      ? `${format(listFrom, 'EEEE, MMMM d')} — ${bookings.length} reservations`
      : `${from} – ${to} — ${bookings.length} reservations`
  }, [view, listFrom, listTo, timelineDate, calendarMonth, bookings.length])

  const viewButtons: Array<{ mode: ViewMode; icon: React.ElementType; label: string }> = [
    { mode: 'list', icon: List, label: 'List' },
    { mode: 'timeline', icon: Clock, label: 'Timeline' },
    { mode: 'calendar', icon: Calendar, label: 'Calendar' },
  ]

  return (
    <div>
      <PageHeader
        title="Bookings"
        description={description}
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" /> New Booking
          </Button>
        }
      />

      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">

        {/* View switcher */}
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

        {/* ── List: from → to date range ── */}
        {view === 'list' && (
          <div className={datePickerPill}>
            <Calendar className="h-4 w-4 text-[var(--color-accent-amber)] shrink-0" />
            <input
              type="date"
              value={format(listFrom, 'yyyy-MM-dd')}
              onChange={(e) => {
                const d = new Date(e.target.value)
                setListFrom(d)
                if (d > listTo) setListTo(d)
              }}
              className={inputClass}
            />
            <ArrowRight className="h-3.5 w-3.5 text-[var(--color-text-muted)] shrink-0" />
            <input
              type="date"
              value={format(listTo, 'yyyy-MM-dd')}
              min={format(listFrom, 'yyyy-MM-dd')}
              onChange={(e) => {
                const d = new Date(e.target.value)
                setListTo(d)
                if (d < listFrom) setListFrom(d)
              }}
              className={inputClass}
            />
          </div>
        )}

        {/* ── Timeline: prev / date / next / Today ── */}
        {view === 'timeline' && (
          <div className="flex items-center gap-1">
            <button className={navBtn} onClick={() => setTimelineDate((d) => subDays(d, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className={datePickerPill}>
              <Calendar className="h-4 w-4 text-[var(--color-accent-amber)] shrink-0" />
              <input
                type="date"
                value={format(timelineDate, 'yyyy-MM-dd')}
                onChange={(e) => setTimelineDate(new Date(e.target.value))}
                className={inputClass}
              />
            </div>
            <button className={navBtn} onClick={() => setTimelineDate((d) => addDays(d, 1))}>
              <ChevronRight className="h-4 w-4" />
            </button>
            {!isToday(timelineDate) && (
              <button
                onClick={() => setTimelineDate(today)}
                className="ml-1 text-xs text-[var(--color-accent-amber)] hover:underline"
              >
                Today
              </button>
            )}
          </div>
        )}

        {/* ── Calendar: prev / Month Year / next ── */}
        {view === 'calendar' && (
          <div className="flex items-center gap-1">
            <button className={navBtn} onClick={() => setCalendarMonth((m) => startOfMonth(subMonths(m, 1)))}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-medium text-[var(--color-text-primary)] min-w-[120px] text-center">
              {format(calendarMonth, 'MMMM yyyy')}
            </span>
            <button className={navBtn} onClick={() => setCalendarMonth((m) => startOfMonth(addMonths(m, 1)))}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Search (list only) */}
        {view === 'list' && (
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
        )}
      </div>

      {/* ── Content ──────────────────────────────────────────────────────── */}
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
            <p className="text-sm text-[var(--color-text-muted)]">Try adjusting the date range or filters</p>
          </div>
        ) : (
          <motion.div variants={staggerContainer} initial="initial" animate="animate" className="space-y-2">
            {bookings.map((b) => (
              <BookingCard key={b.id} booking={b} onClick={() => setSelectedDocumentId(b.documentId)} />
            ))}
          </motion.div>
        )
      ) : view === 'timeline' ? (
        <BookingTimeline
          bookings={bookings}
          areas={areas}
          onBookingClick={(documentId) => setSelectedDocumentId(documentId)}
        />
      ) : (
        /* Calendar grid */
        <div>
          <div className="grid grid-cols-7 gap-px mb-1">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="text-center text-xs text-[var(--color-text-muted)] py-2 font-medium">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px border border-[var(--color-border-subtle)] rounded-[var(--radius-lg)] overflow-hidden">
            {calendarDays.map((day, i) => {
              if (day === null) {
                return <div key={`empty-${i}`} className="min-h-[100px] bg-[var(--color-bg-elevated)]/30" />
              }
              const dateStr = format(day, 'yyyy-MM-dd')
              const dayBookings = bookingsByDate[dateStr] ?? []
              const visible = dayBookings.slice(0, 3)
              const overflow = dayBookings.length - visible.length
              return (
                <button
                  key={day.toISOString()}
                  onClick={() => { setTimelineDate(day); setView('timeline') }}
                  className={`min-h-[100px] p-2 text-left transition-colors flex flex-col gap-1 cursor-pointer hover:bg-[var(--color-bg-elevated)] bg-[var(--color-bg-base)] ${
                    isToday(day) ? 'ring-1 ring-inset ring-[var(--color-accent-amber)]' : ''
                  }`}
                >
                  <span className={`text-xs font-semibold ${isToday(day) ? 'text-[var(--color-accent-amber)]' : 'text-[var(--color-text-muted)]'}`}>
                    {day.getDate()}
                  </span>
                  {visible.map((b) => (
                    <span
                      key={b.documentId}
                      className="block w-full truncate text-[0.68rem] leading-tight bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)] rounded px-1 py-0.5 font-medium"
                    >
                      {b.time ? `${b.time} ` : ''}{b.guest?.name ?? '—'}
                    </span>
                  ))}
                  {overflow > 0 && (
                    <span className="text-[0.65rem] text-[var(--color-text-muted)] pl-0.5">
                      +{overflow} more
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <BookingForm open={showForm} onClose={() => setShowForm(false)} />
      <BookingDetailPanel documentId={selectedDocumentId} onClose={() => setSelectedDocumentId(null)} />
    </div>
  )
}
