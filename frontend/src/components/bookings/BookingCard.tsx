import { motion } from 'framer-motion'
import { Users, Clock, MapPin } from 'lucide-react'
import type { Booking } from '@/lib/types/booking'
import { BookingStatusBadge } from './BookingStatusBadge'
import { fadeInUp } from '@/lib/motion'

interface BookingCardProps {
  booking: Booking
  onClick: () => void
}

export function BookingCard({ booking, onClick }: BookingCardProps) {
  return (
    <motion.button
      variants={fadeInUp}
      layout
      onClick={onClick}
      className="flex items-center gap-4 w-full rounded-[var(--radius-md)] p-4 bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] hover:border-[var(--color-border-default)] transition-all text-left cursor-pointer"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-bg-elevated)] text-sm font-semibold text-[var(--color-text-primary)] shrink-0">
        {booking.guest.name.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm font-medium text-[var(--color-text-primary)] truncate">
            {booking.guest.name}
          </span>
          <BookingStatusBadge status={booking.status} />
        </div>
        <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)]">
          <span>{booking.time}</span>
          <span className="flex items-center gap-1"><Users className="h-3 w-3" />{booking.people}</span>
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{booking.duration}m</span>
          {booking.bookingTables?.[0]?.name && (
            <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{booking.bookingTables[0].name}</span>
          )}
        </div>
      </div>
    </motion.button>
  )
}
