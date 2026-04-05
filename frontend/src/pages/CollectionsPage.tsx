import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, isToday, isTomorrow, parseISO } from 'date-fns'
import { Package, Clock, User, Phone, ChevronRight, ChevronLeft, Search, Check } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { db } from '@/lib/db/database'
import { useUpdateBookingStatus } from '@/lib/queries/useBookings'
import type { Booking, BookingStatus } from '@/lib/types/booking'
import type { BookingPreOrderItem } from '@/lib/types/pos'
import { todayISO } from '@/lib/utils/date'

// ─── Status config for collection orders ─────────────────────────────────────

type CollectionStatus = 'request' | 'approved' | 'arrived' | 'left' | 'canceled'

const COLUMN_CONFIG: {
  status: CollectionStatus
  label: string
  color: string
  bg: string
  border: string
  next?: CollectionStatus
  nextLabel?: string
}[] = [
  {
    status: 'request',
    label: 'New',
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    next: 'approved',
    nextLabel: 'Accept',
  },
  {
    status: 'approved',
    label: 'Preparing',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    next: 'arrived',
    nextLabel: 'Ready',
  },
  {
    status: 'arrived',
    label: 'Ready',
    color: 'text-green-600',
    bg: 'bg-green-50',
    border: 'border-green-200',
    next: 'left',
    nextLabel: 'Collected',
  },
  {
    status: 'left',
    label: 'Collected',
    color: 'text-gray-500',
    bg: 'bg-gray-50',
    border: 'border-gray-200',
  },
]

// ─── Date label helper ────────────────────────────────────────────────────────

function dateLabel(dateStr: string) {
  const d = parseISO(dateStr)
  if (isToday(d)) return 'Today'
  if (isTomorrow(d)) return 'Tomorrow'
  return format(d, 'EEE d MMM')
}

// ─── Order card ───────────────────────────────────────────────────────────────

function OrderCard({
  booking,
  items,
  config,
  onAdvance,
  advancing,
}: {
  booking: Booking
  items: BookingPreOrderItem[]
  config: (typeof COLUMN_CONFIG)[number]
  onAdvance: (documentId: string, status: BookingStatus) => void
  advancing: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const total = items.reduce(
    (s, i) => s + (i.menuItem?.basePrice ?? 0) * i.quantity,
    0,
  )
  const itemCount = items.reduce((s, i) => s + i.quantity, 0)

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.18 }}
      className="bg-[var(--color-bg-surface)] rounded-[var(--radius-lg)] border border-[var(--color-border-default)] overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div
        className="flex items-start gap-3 p-4 cursor-pointer select-none"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-[var(--color-text-primary)] truncate">
            {booking.guest?.name ?? 'Guest'}
          </p>
          <div className="flex items-center gap-2 mt-0.5 text-xs text-[var(--color-text-muted)]">
            <Clock className="h-3 w-3 shrink-0" />
            <span>{booking.time}</span>
            <span>·</span>
            <span>{dateLabel(booking.date)}</span>
          </div>
          {booking.guest?.phone && (
            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[var(--color-text-muted)]">
              <Phone className="h-3 w-3 shrink-0" />
              <span>{booking.guest.phone}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-xs font-semibold text-[var(--color-text-primary)]">
            €{total.toFixed(2)}
          </span>
          <span className="text-xs text-[var(--color-text-muted)]">
            {itemCount} item{itemCount !== 1 ? 's' : ''}
          </span>
          {expanded ? (
            <ChevronLeft className="h-3.5 w-3.5 text-[var(--color-text-muted)] rotate-90 mt-1" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[var(--color-text-muted)] -rotate-90 mt-1" />
          )}
        </div>
      </div>

      {/* Items list */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-3 space-y-1 border-t border-[var(--color-border-subtle)] pt-3">
              {items.length === 0 ? (
                <p className="text-xs text-[var(--color-text-muted)]">No items recorded.</p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.documentId}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-[var(--color-text-primary)]">
                      <span className="font-medium text-[var(--color-text-muted)] mr-1.5">
                        {item.quantity}×
                      </span>
                      {item.menuItem?.name ?? '—'}
                      {item.variant?.name ? (
                        <span className="text-xs text-[var(--color-text-muted)] ml-1">
                          ({item.variant.name})
                        </span>
                      ) : null}
                    </span>
                    <span className="text-[var(--color-text-muted)] text-xs">
                      €{((item.menuItem?.basePrice ?? 0) * item.quantity).toFixed(2)}
                    </span>
                  </div>
                ))
              )}
              {booking.comment && (
                <p className="text-xs text-[var(--color-text-muted)] italic pt-1 border-t border-[var(--color-border-subtle)] mt-2">
                  "{booking.comment}"
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action footer */}
      {config.next && (
        <div className="px-4 pb-4">
          <Button
            size="sm"
            className="w-full"
            loading={advancing}
            onClick={() => onAdvance(booking.documentId, config.next as BookingStatus)}
          >
            <Check className="h-3.5 w-3.5 mr-1.5" />
            {config.nextLabel}
          </Button>
        </div>
      )}
    </motion.div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CollectionsPage() {
  const [search, setSearch] = useState('')
  const [advancingId, setAdvancingId] = useState<string | null>(null)
  const updateStatus = useUpdateBookingStatus()

  // Load all collection bookings and pre-order items from Dexie
  const allBookings = useLiveQuery(() => db.bookings.toArray(), [])
  const allPreOrders = useLiveQuery(() => db.preOrderItems.toArray(), [])

  const collectionBookings = useMemo(() => {
    if (!allBookings) return []
    return allBookings
      .filter((b) => b.source === 'collection' && b.status !== 'no_show')
      .sort((a, b) => {
        // Today first, then by date+time
        const aToday = a.date === todayISO() ? 0 : 1
        const bToday = b.date === todayISO() ? 0 : 1
        if (aToday !== bToday) return aToday - bToday
        return (a.date + a.time).localeCompare(b.date + b.time)
      })
  }, [allBookings])

  const filtered = useMemo(() => {
    if (!search.trim()) return collectionBookings
    const q = search.toLowerCase()
    return collectionBookings.filter(
      (b) =>
        b.guest?.name?.toLowerCase().includes(q) ||
        b.guest?.phone?.toLowerCase().includes(q),
    )
  }, [collectionBookings, search])

  const preOrdersByBooking = useMemo(() => {
    const map = new Map<string, BookingPreOrderItem[]>()
    for (const item of allPreOrders ?? []) {
      const key = item.bookingDocumentId ?? ''
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(item)
    }
    return map
  }, [allPreOrders])

  const handleAdvance = async (documentId: string, status: BookingStatus) => {
    setAdvancingId(documentId)
    try {
      await updateStatus.mutateAsync({ documentId, status })
    } finally {
      setAdvancingId(null)
    }
  }

  const isLoading = allBookings === undefined

  // Group by status column
  const byStatus = useMemo(() => {
    const map = new Map<CollectionStatus, Booking[]>()
    for (const col of COLUMN_CONFIG) map.set(col.status, [])
    for (const b of filtered) {
      const s = b.status as CollectionStatus
      if (map.has(s)) map.get(s)!.push(b)
    }
    return map
  }, [filtered])

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Collection Orders"
        description="Orders placed for pickup — no table required"
      />

      {/* Search */}
      <div className="relative max-w-xs mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
        <input
          placeholder="Search by name or phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
        />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-[var(--color-text-muted)] text-sm">
          Loading…
        </div>
      ) : collectionBookings.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-bg-elevated)] mb-4">
            <Package className="h-7 w-7 text-[var(--color-text-muted)]" />
          </div>
          <p className="font-semibold text-[var(--color-text-primary)] mb-1">No collection orders yet</p>
          <p className="text-sm text-[var(--color-text-muted)] max-w-xs">
            When customers place collection orders from your booking page, they'll appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 flex-1 items-start">
          {COLUMN_CONFIG.map((col) => {
            const orders = byStatus.get(col.status) ?? []
            return (
              <div key={col.status} className="flex flex-col gap-3">
                {/* Column header */}
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${col.bg} ${col.color} border ${col.border}`}
                  >
                    {col.label}
                  </span>
                  {orders.length > 0 && (
                    <span className="text-xs text-[var(--color-text-muted)] font-medium">
                      {orders.length}
                    </span>
                  )}
                </div>

                {/* Cards */}
                <div className="space-y-3 min-h-[4rem]">
                  <AnimatePresence>
                    {orders.length === 0 ? (
                      <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border-subtle)] h-16 flex items-center justify-center">
                        <span className="text-xs text-[var(--color-text-muted)]">Empty</span>
                      </div>
                    ) : (
                      orders.map((booking) => (
                        <OrderCard
                          key={booking.documentId}
                          booking={booking}
                          items={preOrdersByBooking.get(booking.documentId) ?? []}
                          config={col}
                          onAdvance={handleAdvance}
                          advancing={advancingId === booking.documentId}
                        />
                      ))
                    )}
                  </AnimatePresence>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
