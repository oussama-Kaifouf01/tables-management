import { useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { WeekGrid } from '@/components/opening-hours/WeekGrid'
import { OpeningHourForm } from '@/components/opening-hours/OpeningHourForm'
import { Skeleton } from '@/components/ui/Skeleton'
import { useOpeningHours } from '@/lib/queries/useOpeningHours'
import type { OpeningHour } from '@/lib/types/openingHour'

export default function OpeningHoursPage() {
  const { data: resp, isLoading } = useOpeningHours()
  const hours = resp?.data ?? []
  const [showForm, setShowForm] = useState(false)
  const [editHour, setEditHour] = useState<OpeningHour | null>(null)
  const [defaultDay, setDefaultDay] = useState(1)

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Opening Hours" description="Configure your weekly schedule" />
        <div className="grid grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={200} />)}
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Opening Hours" description="Configure when your restaurant accepts bookings" />
      <WeekGrid
        hours={hours}
        onSlotClick={(day) => { setDefaultDay(day); setEditHour(null); setShowForm(true) }}
        onEditHour={(h) => { setEditHour(h); setShowForm(true) }}
      />
      <OpeningHourForm
        open={showForm}
        onClose={() => { setShowForm(false); setEditHour(null) }}
        hour={editHour}
        defaultDay={defaultDay}
      />
    </div>
  )
}
