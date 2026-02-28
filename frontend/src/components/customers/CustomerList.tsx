import { useState, useMemo } from 'react'
import { Search, Users, Calendar, ArrowRight } from 'lucide-react'
import { motion } from 'framer-motion'
import { format, addDays } from 'date-fns'
import { SkeletonRow } from '@/components/ui/Skeleton'
import { useBookings } from '@/lib/queries/useBookings'
import { useDebounce } from '@/hooks/useDebounce'
import { staggerContainer, fadeInUp } from '@/lib/motion'
import type { Booking } from '@/lib/types/booking'

const today = new Date()
type Mode = 'upcoming' | 'all'

interface CustomerListProps {
  onSelectBooking: (booking: Booking) => void
  selectedBookingId: string | null
}

export function CustomerList({ onSelectBooking, selectedBookingId }: CustomerListProps) {
  const [mode, setMode] = useState<Mode>('upcoming')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState(today)
  const [dateTo, setDateTo] = useState(addDays(today, 30))
  const debouncedSearch = useDebounce(search)

  // Upcoming: date-ranged bookings
  const { data: upcomingResp, isLoading: upcomingLoading } = useBookings({
    dateFrom: format(dateFrom, 'yyyy-MM-dd'),
    dateTo: format(dateTo, 'yyyy-MM-dd'),
    search: debouncedSearch || undefined,
    pageSize: 200,
  })

  // All: no date filter — fetch all bookings for this restaurant
  const { data: allResp, isLoading: allLoading } = useBookings({
    search: debouncedSearch || undefined,
    pageSize: 500,
  })

  // Deduplicate all bookings by guest name → keep most recent booking per guest
  const allGuests = useMemo(() => {
    const bookings = allResp?.data ?? []
    const map = new Map<string, Booking>()
    for (const b of bookings) {
      const key = (b.guest?.name ?? '').toLowerCase().trim() || b.documentId
      const existing = map.get(key)
      if (!existing || b.date > existing.date || (b.date === existing.date && b.time > existing.time)) {
        map.set(key, b)
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (a.guest?.name ?? '').localeCompare(b.guest?.name ?? ''),
    )
  }, [allResp])

  const upcomingBookings = upcomingResp?.data ?? []
  const isLoading = mode === 'upcoming' ? upcomingLoading : allLoading

  return (
    <div className="flex flex-col h-full">
      {/* Mode tabs */}
      <div className="flex border-b border-[var(--color-border-subtle)]">
        {(['upcoming', 'all'] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => { setMode(m); setSearch('') }}
            className={`flex-1 py-2.5 text-xs font-medium transition-colors ${
              mode === m
                ? 'text-[var(--color-accent-amber)] border-b-2 border-[var(--color-accent-amber)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
            }`}
          >
            {m === 'upcoming' ? 'Upcoming' : 'All Guests'}
          </button>
        ))}
      </div>

      {/* Date range (upcoming mode only) */}
      {mode === 'upcoming' && (
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-[var(--color-border-subtle)]">
          <Calendar className="h-3.5 w-3.5 text-[var(--color-accent-amber)] shrink-0" />
          <input
            type="date"
            value={format(dateFrom, 'yyyy-MM-dd')}
            onChange={(e) => {
              const d = new Date(e.target.value)
              setDateFrom(d)
              if (d > dateTo) setDateTo(d)
            }}
            className="bg-transparent text-xs text-[var(--color-text-primary)] focus:outline-none flex-1 min-w-0"
          />
          <ArrowRight className="h-3 w-3 text-[var(--color-text-muted)] shrink-0" />
          <input
            type="date"
            value={format(dateTo, 'yyyy-MM-dd')}
            min={format(dateFrom, 'yyyy-MM-dd')}
            onChange={(e) => {
              const d = new Date(e.target.value)
              setDateTo(d)
              if (d < dateFrom) setDateFrom(d)
            }}
            className="bg-transparent text-xs text-[var(--color-text-primary)] focus:outline-none flex-1 min-w-0"
          />
        </div>
      )}

      {/* Search */}
      <div className="p-3 border-b border-[var(--color-border-subtle)]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
          <input
            placeholder={mode === 'upcoming' ? 'Search guests...' : 'Search all guests...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
          />
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="space-y-1 p-2">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : mode === 'upcoming' ? (
          upcomingBookings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Calendar className="h-10 w-10 text-[var(--color-text-muted)] mb-3" />
              <p className="text-sm text-[var(--color-text-muted)]">No bookings in this range</p>
            </div>
          ) : (
            <motion.div variants={staggerContainer} initial="initial" animate="animate" className="p-2 space-y-1">
              {upcomingBookings.map((b) => (
                <BookingRow
                  key={b.documentId}
                  booking={b}
                  isSelected={selectedBookingId === b.documentId}
                  onClick={() => onSelectBooking(b)}
                  subtitle={`${b.date} · ${b.time} · ${b.people} guests`}
                />
              ))}
            </motion.div>
          )
        ) : allGuests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Users className="h-10 w-10 text-[var(--color-text-muted)] mb-3" />
            <p className="text-sm text-[var(--color-text-muted)]">No guests found</p>
          </div>
        ) : (
          <motion.div variants={staggerContainer} initial="initial" animate="animate" className="p-2 space-y-1">
            {allGuests.map((b) => (
              <BookingRow
                key={b.documentId}
                booking={b}
                isSelected={selectedBookingId === b.documentId}
                onClick={() => onSelectBooking(b)}
                subtitle={b.guest?.email || b.guest?.phone || 'No contact info'}
              />
            ))}
          </motion.div>
        )}
      </div>
    </div>
  )
}

function BookingRow({
  booking,
  isSelected,
  onClick,
  subtitle,
}: {
  booking: Booking
  isSelected: boolean
  onClick: () => void
  subtitle: string
}) {
  return (
    <motion.button
      variants={fadeInUp}
      onClick={onClick}
      className={`flex items-center gap-3 w-full rounded-[var(--radius-md)] p-3 text-left transition-colors cursor-pointer ${
        isSelected
          ? 'bg-[var(--color-accent-amber-dim)] border border-[var(--color-accent-amber)]/20'
          : 'hover:bg-[var(--color-bg-elevated)]'
      }`}
    >
      <div className="h-9 w-9 rounded-full bg-[var(--color-bg-elevated)] flex items-center justify-center text-sm font-semibold text-[var(--color-text-primary)] shrink-0">
        {booking.guest?.name?.charAt(0).toUpperCase() ?? '?'}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
          {booking.guest?.name ?? 'Unknown'}
        </p>
        <p className="text-xs text-[var(--color-text-muted)] truncate">{subtitle}</p>
      </div>
    </motion.button>
  )
}
