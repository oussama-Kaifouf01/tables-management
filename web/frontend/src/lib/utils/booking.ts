import { translateUi } from '@/lib/uiTranslation'
import type { BookingStatus } from '@/lib/types/booking'

export const STATUS_CONFIG: Record<BookingStatus, {
  label: string
  color: string
  textColor: string
  dotColor: string
}> = {
  request:  { get label() { return translateUi("Request") },   color: 'bg-[var(--color-accent-amber-dim)]',  textColor: 'text-[var(--color-accent-amber)]', dotColor: '#e8a838' },
  approved: { get label() { return translateUi("Confirmed") }, color: 'bg-[var(--color-accent-green-dim)]',  textColor: 'text-[var(--color-accent-green)]', dotColor: '#7a9e7e' },
  arrived:  { get label() { return translateUi("Arrived") },   color: 'bg-blue-500/20',                      textColor: 'text-[var(--color-accent-blue)]',   dotColor: '#6b9fd4' },
  in_delivery: { get label() { return translateUi("In Delivery") }, color: 'bg-violet-500/20',               textColor: 'text-[var(--color-accent-violet)]', dotColor: '#9b7fe8' },
  seated:   { get label() { return translateUi("Seated") },    color: 'bg-violet-500/20',                    textColor: 'text-[var(--color-accent-violet)]', dotColor: '#9b7fe8' },
  left:     { get label() { return translateUi("Departed") },      color: 'bg-zinc-500/20',                      textColor: 'text-zinc-400',                     dotColor: '#8a8a8a' },
  no_show:  { get label() { return translateUi("No Show") },   color: 'bg-[var(--color-accent-red-dim)]',    textColor: 'text-[var(--color-accent-red)]',    dotColor: '#c0614a' },
  canceled: { get label() { return translateUi("Canceled") },  color: 'bg-red-500/10',                       textColor: 'text-red-500/70',                   dotColor: '#8a3a2a' },
  waitlist: { get label() { return translateUi("Waitlist") },  color: 'bg-orange-500/20',                    textColor: 'text-orange-400',                   dotColor: '#d4874a' },
}

export function getStatusActions(status: BookingStatus): Array<{
  label: string
  targetStatus: BookingStatus
  variant: 'primary' | 'danger' | 'default'
}> {
  switch (status) {
    case 'request':
      return [
        { get label() { return translateUi("Approve") }, targetStatus: 'approved', variant: 'primary' },
        { get label() { return translateUi("Decline") }, targetStatus: 'canceled', variant: 'danger' },
      ]
    case 'approved':
      return [
        { get label() { return translateUi("Mark Arrived") }, targetStatus: 'arrived', variant: 'primary' },
        { get label() { return translateUi("Cancel") }, targetStatus: 'canceled', variant: 'danger' },
      ]
    case 'arrived':
    case 'seated':
      return [
        { get label() { return translateUi("Mark Left") }, targetStatus: 'left', variant: 'default' },
        { get label() { return translateUi("No Show") }, targetStatus: 'no_show', variant: 'danger' },
      ]
    case 'waitlist':
      return [
        { get label() { return translateUi("Approve") }, targetStatus: 'approved', variant: 'primary' },
        { get label() { return translateUi("Cancel") }, targetStatus: 'canceled', variant: 'danger' },
      ]
    default:
      return []
  }
}
