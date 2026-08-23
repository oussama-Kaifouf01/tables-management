import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '@/lib/utils/date'
import { PageHeader } from '@/components/layout/PageHeader'
import { CustomerList } from '@/components/customers/CustomerList'
import { BookingStatusBadge } from '@/components/bookings/BookingStatusBadge'
import { BookingDetailPanel } from '@/components/bookings/BookingDetailPanel'
import { Users, Phone, Mail, UtensilsCrossed, CalendarDays, DollarSign } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import type { GuestProfile } from '@/lib/types/booking'

export default function CustomersPage() {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<GuestProfile | null>(null)
  const [openBookingId, setOpenBookingId] = useState<string | null>(null)

  return (
    <div className="relative">
      <PageHeader title={t('customers.title')} description={t('customers.description')} />
      <div className="flex gap-6 h-[calc(100vh-12rem)]">

        {/* Left: guest list */}
        <div className="w-80 shrink-0 h-full flex flex-col rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] overflow-hidden">
          <CustomerList
            onSelectGuest={setSelected}
            selectedGuestKey={selected?.key ?? null}
          />
        </div>

        {/* Right: guest profile */}
        <div className="flex-1 overflow-y-auto">
          {selected === null ? (
            <div className="flex flex-col items-center justify-center h-full text-[var(--color-text-muted)]">
              <Users className="h-10 w-10 mb-3" />
              <p className="text-sm">{t('customers.selectGuest')}</p>
            </div>
          ) : (
            <div className="space-y-4">

              {/* Profile header */}
              <div className="rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] p-5">
                <div className="flex items-start gap-4">
                  <div className="h-14 w-14 rounded-full bg-[var(--color-bg-elevated)] flex items-center justify-center text-xl font-bold text-[var(--color-text-primary)] shrink-0">
                    {(selected.name || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-semibold text-[var(--color-text-primary)] truncate">
                      {selected.name || 'Unknown Guest'}
                    </h2>
                    <div className="flex flex-col gap-1 mt-1">
                      {selected.phone && (
                        <span className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)]">
                          <Phone className="h-3.5 w-3.5" /> {selected.phone}
                        </span>
                      )}
                      {selected.email && (
                        <span className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)]">
                          <Mail className="h-3.5 w-3.5" /> {selected.email}
                        </span>
                      )}
                      {!selected.phone && !selected.email && (
                        <span className="text-sm text-[var(--color-text-muted)]">{t('customers.noContactInfo')}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 gap-3 mt-4">
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-2xl font-bold text-[var(--color-text-primary)]">{selected.visitCount}</p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                      {t('customers.visits')}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-2xl font-bold text-[var(--color-text-primary)]">{selected.totalPeople}</p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{t('customers.totalGuests')}</p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-2xl font-bold text-[var(--color-text-primary)]">
                      {Math.round(selected.totalPeople / selected.visitCount)}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{t('customers.avgParty')}</p>
                  </div>
                </div>
              </div>

              {/* Booking history */}
              <div className="rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] p-4">
                <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" /> {t('customers.bookingHistory')}
                </p>
                <div className="space-y-2">
                  {selected.bookings.map((b) => (
                    <button
                      key={b.documentId}
                      onClick={() => setOpenBookingId(b.documentId)}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] hover:bg-[var(--color-bg-overlay)] transition-colors text-left cursor-pointer group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm font-medium text-[var(--color-text-primary)]">
                            {format(parseISO(b.date), 'EEE, MMM d yyyy', { locale: getDateLocale() })}
                          </span>
                          <BookingStatusBadge status={b.status} />
                        </div>
                        <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)]">
                          <span>{b.time}</span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3 w-3" /> {b.people}
                          </span>
                          {b.bookingTables && b.bookingTables.length > 0 && (
                            <span className="flex items-center gap-1">
                              <UtensilsCrossed className="h-3 w-3" />
                              {b.bookingTables.map((bt) => bt.name).join(', ')}
                            </span>
                          )}
                          {b.status === 'left' && (
                            <span className="flex items-center gap-1 text-[var(--color-accent-green)]">
                              <DollarSign className="h-3 w-3" />
                              {Number(b.metadata?.spend ?? 0).toFixed(2)}
                              {Number(b.metadata?.tip ?? 0) > 0 && (
                                <span className="text-[var(--color-text-muted)]">
                                  {t('customers.tip', { amount: Number(b.metadata?.tip ?? 0).toFixed(2) })}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

            </div>
          )}
        </div>
      </div>

      <BookingDetailPanel
        documentId={openBookingId}
        onClose={() => setOpenBookingId(null)}
      />
    </div>
  )
}
