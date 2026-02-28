import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { CustomerList } from '@/components/customers/CustomerList'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { BookingStatusBadge } from '@/components/bookings/BookingStatusBadge'
import { ArrowRight, UtensilsCrossed, Users } from 'lucide-react'
import type { Booking } from '@/lib/types/booking'

export default function CustomersPage() {
  const [selected, setSelected] = useState<Booking | null>(null)
  const navigate = useNavigate()

  return (
    <div>
      <PageHeader title="Customers" description="Guest CRM and history" />
      <div className="flex gap-6 h-[calc(100vh-12rem)]">
        <div className="w-80 shrink-0 rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] overflow-hidden">
          <CustomerList
            onSelectBooking={setSelected}
            selectedBookingId={selected?.documentId ?? null}
          />
        </div>

        <div className="flex-1 overflow-y-auto">
          {selected === null ? (
            <div className="flex flex-col items-center justify-center h-full text-[var(--color-text-muted)]">
              <Users className="h-10 w-10 mb-3" />
              <p className="text-sm">Select a guest to view booking details</p>
            </div>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-[var(--color-bg-elevated)] flex items-center justify-center text-lg font-bold text-[var(--color-text-primary)]">
                      {selected.guest?.name?.charAt(0).toUpperCase() ?? '?'}
                    </div>
                    <div>
                      <CardTitle>{selected.guest?.name ?? 'Unknown Guest'}</CardTitle>
                      <p className="text-sm text-[var(--color-text-muted)]">
                        {selected.guest?.email || selected.guest?.phone || 'No contact info'}
                      </p>
                    </div>
                  </div>
                  <BookingStatusBadge status={selected.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-xs text-[var(--color-text-muted)] mb-1">Date</p>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">{selected.date}</p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-xs text-[var(--color-text-muted)] mb-1">Time</p>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">{selected.time}</p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-3 text-center">
                    <p className="text-xs text-[var(--color-text-muted)] mb-1">Guests</p>
                    <p className="text-sm font-medium text-[var(--color-text-primary)]">{selected.people}</p>
                  </div>
                </div>

                {selected.bookingTables && selected.bookingTables.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                      Tables
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selected.bookingTables.map((bt) => (
                        <span
                          key={bt.id}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] text-xs text-[var(--color-text-secondary)]"
                        >
                          <UtensilsCrossed className="h-3 w-3" />
                          {bt.name}
                          {bt.areaSnapshot?.name && (
                            <span className="text-[var(--color-text-muted)]">· {bt.areaSnapshot.name}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selected.comment && (
                  <div>
                    <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-1">
                      Guest Note
                    </p>
                    <p className="text-sm text-[var(--color-text-secondary)]">{selected.comment}</p>
                  </div>
                )}

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate(`/bookings/${selected.documentId}`)}
                >
                  View Full Booking
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
