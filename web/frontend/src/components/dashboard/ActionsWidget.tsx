import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useMemo, useState } from 'react'
import { X, Clock, Bell } from 'lucide-react'
import { format, parseISO, isAfter, isBefore, subMinutes, addMinutes } from 'date-fns'
import type { Booking } from '@/lib/types/booking'
import { useUpdateBookingStatus } from '@/lib/queries/useBookings'

interface Props {
  todayBookings: Booking[]
  requests: Booking[]
}

export function ActionsWidget({ todayBookings, requests }: Props) {
  useUiLanguage()

  const updateStatus = useUpdateBookingStatus()
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const now = new Date()

  const arrivals = useMemo(() =>
    todayBookings.filter((b) => {
      if (b.status !== 'approved') return false
      if (dismissed.has(b.documentId)) return false
      const bookingTime = parseISO(`${b.date}T${b.time}`)
      const windowStart = subMinutes(bookingTime, 10)
      const windowEnd   = addMinutes(bookingTime, b.duration ?? 90)
      return isAfter(now, windowStart) && isBefore(now, windowEnd)
    }),
  [todayBookings, dismissed])

  const pendingRequests = useMemo(() =>
    requests
      .filter((b) => b.status === 'request' && !dismissed.has(b.documentId))
      .sort((a, b) => {
        const aTime = parseISO(`${a.date}T${a.time}`).getTime()
        const bTime = parseISO(`${b.date}T${b.time}`).getTime()
        return aTime - bTime
      }),
  [requests, dismissed])

  const total = arrivals.length + pendingRequests.length

  const dismiss = (documentId: string) =>
    setDismissed((prev) => new Set(prev).add(documentId))

  const mutate = (documentId: string, status: 'arrived' | 'no_show' | 'approved' | 'canceled') =>
    updateStatus.mutate({ documentId, status })

  return (
    <div className="rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--color-border-subtle)]">
        <p className="text-sm font-semibold text-[var(--color-text-primary)]">{translateUi("Actions")}</p>
        {total > 0 && (
          <span className="ml-auto text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
            {total}
          </span>
        )}
      </div>

      {total === 0 ? (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-8">
          {translateUi("Nothing to action right now")}</p>
      ) : (
        <div className="max-h-[calc(100dvh-16rem)] overflow-y-auto">

          {/* Arrivals section */}
          {arrivals.length > 0 && (
            <div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--color-bg-elevated)]">
                <Clock className="h-3 w-3 text-[var(--color-accent-amber)]" />
                <span className="text-[10px] font-semibold text-[var(--color-accent-amber)] uppercase tracking-wide">
                  {translateUi("Arrivals")}</span>
              </div>
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {arrivals.map((b) => (
                  <BookingItem
                    key={b.documentId}
                    booking={b}
                    type="arrival"
                    isPending={updateStatus.isPending}
                    onDismiss={dismiss}
                    onMutate={mutate}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Requests section */}
          {pendingRequests.length > 0 && (
            <div className={arrivals.length > 0 ? 'border-t border-[var(--color-border-subtle)]' : ''}>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--color-bg-elevated)]">
                <Bell className="h-3 w-3 text-[var(--color-accent-amber)]" />
                <span className="text-[10px] font-semibold text-[var(--color-accent-amber)] uppercase tracking-wide">
                  {translateUi("Requests")}</span>
              </div>
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {pendingRequests.map((b) => (
                  <BookingItem
                    key={b.documentId}
                    booking={b}
                    type="request"
                    isPending={updateStatus.isPending}
                    onDismiss={dismiss}
                    onMutate={mutate}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BookingItem({
  booking: b,
  type,
  isPending,
  onDismiss,
  onMutate,
}: {
  booking: Booking
  type: 'arrival' | 'request'
  isPending: boolean
  onDismiss: (id: string) => void
  onMutate: (id: string, status: 'arrived' | 'no_show' | 'approved' | 'canceled') => void
}) {
  useUiLanguage()

  return (
    <div className="p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{b.guest?.name ?? translateUi("Walk-in")}</p>
          <p className="text-xs text-[var(--color-text-muted)]">
            {format(parseISO(b.date), 'MMM d')} · {b.time} · {b.people} {b.people === 1 ? translateUi("guest") : translateUi("guests")}
          </p>
        </div>
        <button
          onClick={() => onDismiss(b.documentId)}
          className="shrink-0 p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {type === 'arrival' ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => onMutate(b.documentId, 'arrived')}
            disabled={isPending}
            className="h-8 rounded-[var(--radius-md)] text-xs font-medium bg-[var(--color-accent-green)] text-white hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            {translateUi("Arrived")}</button>
          <button
            onClick={() => onMutate(b.documentId, 'no_show')}
            disabled={isPending}
            className="h-8 rounded-[var(--radius-md)] text-xs font-medium bg-red-500/15 text-red-400 border border-red-500/20 hover:bg-red-500/25 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {translateUi("No Show")}</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => onMutate(b.documentId, 'approved')}
            disabled={isPending}
            className="h-8 rounded-[var(--radius-md)] text-xs font-medium bg-[var(--color-accent-green)] text-white hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            {translateUi("Approve")}</button>
          <button
            onClick={() => onMutate(b.documentId, 'canceled')}
            disabled={isPending}
            className="h-8 rounded-[var(--radius-md)] text-xs font-medium bg-red-500/15 text-red-400 border border-red-500/20 hover:bg-red-500/25 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {translateUi("Decline")}</button>
        </div>
      )}
    </div>
  )
}
