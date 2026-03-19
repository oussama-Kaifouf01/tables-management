import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/layout/PageHeader'
import { WeekGrid } from '@/components/opening-hours/WeekGrid'
import { OpeningHourForm } from '@/components/opening-hours/OpeningHourForm'
import { Skeleton } from '@/components/ui/Skeleton'
import { useOpeningHours } from '@/lib/queries/useOpeningHours'
import type { OpeningHour } from '@/lib/types/openingHour'

export default function OpeningHoursPage() {
  const { t } = useTranslation()
  const { data: resp, isLoading } = useOpeningHours()
  const hours = resp?.data ?? []
  const [showForm, setShowForm] = useState(false)
  const [editHour, setEditHour] = useState<OpeningHour | null>(null)
  const [defaultDay, setDefaultDay] = useState(1)
  const [defaultSpecial, setDefaultSpecial] = useState(false)

  const openForDay = (day: number) => {
    setDefaultDay(day)
    setDefaultSpecial(false)
    setEditHour(null)
    setShowForm(true)
  }

  const openForSpecial = () => {
    setDefaultSpecial(true)
    setEditHour(null)
    setShowForm(true)
  }

  const openForEdit = (h: OpeningHour) => {
    setEditHour(h)
    setDefaultSpecial(h.special)
    setShowForm(true)
  }

  const handleClose = () => {
    setShowForm(false)
    setEditHour(null)
    setDefaultSpecial(false)
  }

  if (isLoading) {
    return (
      <div>
        <PageHeader title={t('openingHours.title')} description={t('openingHours.description')} />
        <div className="grid grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={200} />)}
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title={t('openingHours.title')} description={t('openingHours.description')} />
      <WeekGrid
        hours={hours}
        onSlotClick={openForDay}
        onEditHour={openForEdit}
        onAddSpecial={openForSpecial}
      />
      <OpeningHourForm
        open={showForm}
        onClose={handleClose}
        hour={editHour}
        defaultDay={defaultDay}
        defaultSpecial={defaultSpecial}
      />
    </div>
  )
}
