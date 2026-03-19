import { useState } from 'react'
import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '@/lib/utils/date'
import { PageHeader } from '@/components/layout/PageHeader'
import { BookingTimeline } from '@/components/bookings/BookingTimeline'
import { BookingDetailPanel } from '@/components/bookings/BookingDetailPanel'
import { BookingForm } from '@/components/bookings/BookingForm'
import { ArrivalsWidget } from '@/components/dashboard/ArrivalsWidget'
import { RequestsWidget } from '@/components/dashboard/RequestsWidget'
import { Skeleton } from '@/components/ui/Skeleton'
import { useTodayBookings, useBookings } from '@/lib/queries/useBookings'
import { useAreas } from '@/lib/queries/useAreas'
import { useOpeningHours } from '@/lib/queries/useOpeningHours'
import { useDashboardTour } from '@/hooks/useDashboardTour'

export default function DashboardPage() {
  const { t } = useTranslation()
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null)
  const [bookingFormOpen, setBookingFormOpen] = useState(false)
  const [newBookingDefaults, setNewBookingDefaults] = useState<{ date?: string; time?: string; duration?: number; tableIds?: string[] } | undefined>()
  const today = format(new Date(), 'yyyy-MM-dd')

  const handleCreateBooking = (tableDocumentId: string, time: string, duration: number) => {
    setNewBookingDefaults({ date: today, time, duration, tableIds: [tableDocumentId] })
    setBookingFormOpen(true)
  }

  const { data: bookingsResp, isLoading } = useTodayBookings()
  const { data: requestsResp } = useBookings({ status: ['request'], pageSize: 100 })
  const { data: areasResp } = useAreas()
  const { data: ohResp } = useOpeningHours()

  const bookings     = bookingsResp?.data ?? []
  const requests     = requestsResp?.data ?? []
  const areas        = areasResp?.data    ?? []
  const openingHours = ohResp?.data       ?? []

  // useDashboardTour(!isLoading)

  return (
    <div className="relative">
      <PageHeader
        title={t('dashboard.title')}
        description={`${format(new Date(), 'EEEE, MMMM d', { locale: getDateLocale() })} — ${t('dashboard.bookings', { count: bookings.length })}`}
      />

      <div className="flex gap-4">
        {/* Timeline — 8/10 */}
        <div id="timeline-container" className="flex-[8] min-w-0 rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border-subtle)]">
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('dashboard.todaysTimeline')}</p>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{format(new Date(), 'EEEE, MMMM d', { locale: getDateLocale() })}</p>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]">
              {t('dashboard.bookings', { count: bookings.length })}
            </span>
          </div>
          <div className="p-4">
            {isLoading ? (
              <Skeleton variant="rectangular" height={300} />
            ) : (
              <BookingTimeline
                bookings={bookings}
                areas={areas}
                openingHours={openingHours}
                date={today}
                onBookingClick={setSelectedDocumentId}
                onCreateBooking={handleCreateBooking}
              />
            )}
          </div>
        </div>

        {/* Widgets — 2/10 */}
        <div className="flex-[2] min-w-[180px] flex flex-col gap-4">
          <ArrivalsWidget todayBookings={bookings} />
          <RequestsWidget requests={requests} />
        </div>
      </div>

      <BookingDetailPanel
        documentId={selectedDocumentId}
        onClose={() => setSelectedDocumentId(null)}
      />

      <BookingForm
        open={bookingFormOpen}
        onClose={() => { setBookingFormOpen(false); setNewBookingDefaults(undefined) }}
        defaults={newBookingDefaults}
      />
    </div>
  )
}
