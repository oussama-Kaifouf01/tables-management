import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { format } from 'date-fns'
import { Users, Clock, ArrowRight } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatsRow } from '@/components/dashboard/StatsRow'
import { TodayTimeline } from '@/components/dashboard/TodayTimeline'
import { OccupancyChart } from '@/components/dashboard/OccupancyChart'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useTodayBookings } from '@/lib/queries/useBookings'
import { useTables } from '@/lib/queries/useTables'
import { STATUS_CONFIG } from '@/lib/utils/booking'
import { fadeInUp, staggerContainer } from '@/lib/motion'
import type { BookingStatus } from '@/lib/types/booking'

export default function DashboardPage() {
  const navigate = useNavigate()
  const { data: bookingsResp, isLoading: loadingBookings } = useTodayBookings()
  const { data: tablesResp } = useTables()

  const bookings = bookingsResp?.data ?? []
  const tables = tablesResp?.data ?? []

  const stats = useMemo(() => {
    const totalBookings = bookings.length
    const totalGuests = bookings.reduce((sum, b) => sum + b.people, 0)
    const activeStatuses: BookingStatus[] = ['arrived', 'seated']
    const activeBookingTableIds = new Set(
      bookings
        .filter((b) => activeStatuses.includes(b.status))
        .flatMap((b) => b.bookingTables?.map((bt) => bt.table?.id) ?? [])
        .filter(Boolean),
    )
    const occupiedTables = activeBookingTableIds.size
    const pendingRequests = bookings.filter((b) => b.status === 'request').length
    return { totalBookings, totalGuests, occupiedTables, pendingRequests }
  }, [bookings, tables])

  const upcoming = useMemo(() => {
    const now = new Date()
    return bookings
      .filter((b) => new Date(b.dateTime) >= now && b.status !== 'canceled')
      .slice(0, 5)
  }, [bookings])

  if (loadingBookings) {
    return (
      <div>
        <PageHeader title="Dashboard" description="At-a-glance overview for your shift" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="rectangular" height={120} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={`${format(new Date(), 'EEEE, MMMM d')} — ${bookings.length} bookings today`}
      />

      <StatsRow {...stats} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <TodayTimeline bookings={bookings} onBookingClick={(documentId) => navigate(`/bookings/${documentId}`)} />
          <OccupancyChart bookings={bookings} />
        </div>

        <motion.div {...fadeInUp}>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Upcoming</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate('/bookings')}>
                View all <ArrowRight className="h-3 w-3 ml-1" />
              </Button>
            </CardHeader>
            <CardContent>
              {upcoming.length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)] py-8 text-center">
                  No upcoming bookings today
                </p>
              ) : (
                <motion.div variants={staggerContainer} initial="initial" animate="animate" className="space-y-2">
                  {upcoming.map((b) => {
                    const cfg = STATUS_CONFIG[b.status]
                    return (
                      <motion.button
                        key={b.id}
                        variants={fadeInUp}
                        onClick={() => navigate(`/bookings/${b.documentId}`)}
                        className="flex items-center gap-3 w-full rounded-[var(--radius-md)] p-3 hover:bg-[var(--color-bg-elevated)] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-bg-elevated)] text-sm font-semibold text-[var(--color-text-primary)]">
                          {b.guest.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                              {b.guest.name}
                            </span>
                            <Badge variant={b.status === 'approved' ? 'green' : b.status === 'request' ? 'amber' : 'default'}>
                              {cfg.label}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)] mt-0.5">
                            <span>{b.time}</span>
                            <span className="flex items-center gap-1">
                              <Users className="h-3 w-3" /> {b.people}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {b.duration}min
                            </span>
                          </div>
                        </div>
                      </motion.button>
                    )
                  })}
                </motion.div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
