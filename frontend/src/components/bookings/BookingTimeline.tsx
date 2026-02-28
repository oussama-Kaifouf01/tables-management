import { useMemo } from 'react'
import type { Booking } from '@/lib/types/booking'
import type { Table } from '@/lib/types/table'
import type { Area } from '@/lib/types/area'
import { STATUS_CONFIG } from '@/lib/utils/booking'

interface BookingTimelineProps {
  bookings: Booking[]
  areas: Area[]
  onBookingClick: (documentId: string) => void
}

export function BookingTimeline({ bookings, areas, onBookingClick }: BookingTimelineProps) {
  const hours = Array.from({ length: 15 }, (_, i) => i + 8)

  const allTables = useMemo(() => {
    return areas.flatMap((a) => (a.tables ?? []).map((t) => ({ ...t, areaName: a.name })))
  }, [areas])

  return (
    <div className="overflow-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)]">
      <div className="min-w-[900px]">
        {/* Header */}
        <div className="flex border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] sticky top-0 z-10">
          <div className="w-36 shrink-0 p-2 text-xs text-[var(--color-text-muted)] font-medium border-r border-[var(--color-border-subtle)]">
            Table
          </div>
          <div className="flex flex-1">
            {hours.map((h) => (
              <div key={h} className="flex-1 p-2 text-xs text-[var(--color-text-muted)] text-center border-r border-[var(--color-border-subtle)] last:border-0">
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>
        </div>

        {/* Rows */}
        {allTables.map((table) => {
          const tableBookings = bookings.filter((b) =>
            b.bookingTables?.some((bt) => bt.table?.id === table.id),
          )
          return (
            <div key={table.id} className="flex border-b border-[var(--color-border-subtle)] last:border-0 hover:bg-[var(--color-bg-elevated)]/30">
              <div className="w-36 shrink-0 p-2 border-r border-[var(--color-border-subtle)]">
                <div className="text-xs font-medium text-[var(--color-text-primary)]">{table.name}</div>
                <div className="text-[10px] text-[var(--color-text-muted)]">{table.areaName}</div>
              </div>
              <div className="flex flex-1 relative h-10">
                {tableBookings.map((b) => {
                  const [hStr, mStr] = b.time.split(':')
                  const startMinute = (Number(hStr) - 8) * 60 + Number(mStr)
                  const totalMinutes = hours.length * 60
                  const leftPct = (startMinute / totalMinutes) * 100
                  const widthPct = (b.duration / totalMinutes) * 100
                  const cfg = STATUS_CONFIG[b.status]
                  return (
                    <button
                      key={b.id}
                      onClick={() => onBookingClick(b.documentId)}
                      className={`absolute top-1 h-8 rounded-[var(--radius-sm)] px-1.5 text-[10px] font-medium truncate ${cfg.color} ${cfg.textColor} hover:opacity-80 transition-opacity cursor-pointer`}
                      style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 2)}%` }}
                      title={`${b.guest.name} (${b.people}p)`}
                    >
                      {b.guest.name.split(' ')[0]}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
