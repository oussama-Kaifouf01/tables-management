import { motion, AnimatePresence } from 'framer-motion'
import { X, Users } from 'lucide-react'
import { slideInRight } from '@/lib/motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import { useUpdateTable } from '@/lib/queries/useTables'
import type { Table } from '@/lib/types/table'
import type { Booking } from '@/lib/types/booking'
import { getDurationProgress } from '@/lib/utils/date'
import { useState, useEffect } from 'react'

interface TableDetailPanelProps {
  table: Table | null
  currentBooking: Booking | null
  onClose: () => void
  onNewBooking: () => void
}

export function TableDetailPanel({ table, currentBooking, onClose, onNewBooking }: TableDetailPanelProps) {
  const { selectTable } = useFloorPlanStore()
  const updateTable = useUpdateTable()
  const [name, setName] = useState('')
  const [seatsMin, setSeatsMin] = useState(1)
  const [seatsMax, setSeatsMax] = useState(2)

  useEffect(() => {
    if (table) {
      setName(table.name)
      setSeatsMin(table.seatsMin)
      setSeatsMax(table.seatsMax)
    }
  }, [table])

  const handleClose = () => {
    selectTable(null)
    onClose()
  }

  const handleSave = () => {
    if (!table) return
    updateTable.mutate({ id: table.id, name, seatsMin, seatsMax } as any)
  }

  return (
    <AnimatePresence>
      {table && (
        <motion.div
          {...slideInRight}
          className="fixed right-0 top-0 bottom-0 w-80 bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] z-50 flex flex-col shadow-2xl"
        >
          <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)]">
            <h3 className="font-display font-semibold text-[var(--color-text-primary)]">
              Table Details
            </h3>
            <button
              onClick={handleClose}
              className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <Input
              label="Table Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Min Seats"
                type="number"
                value={seatsMin}
                onChange={(e) => setSeatsMin(Number(e.target.value))}
              />
              <Input
                label="Max Seats"
                type="number"
                value={seatsMax}
                onChange={(e) => setSeatsMax(Number(e.target.value))}
              />
            </div>

            <div className="flex items-center justify-between py-2">
              <span className="text-sm text-[var(--color-text-secondary)]">Area</span>
              <Badge>{table.area?.name ?? 'None'}</Badge>
            </div>

            <div className="flex items-center justify-between py-2">
              <span className="text-sm text-[var(--color-text-secondary)]">Priority</span>
              <span className="text-sm text-[var(--color-text-primary)]">{table.bookingPriority}</span>
            </div>

            <Button variant="secondary" size="sm" onClick={handleSave} className="w-full" loading={updateTable.isPending}>
              Save Changes
            </Button>

            {currentBooking && (
              <div className="mt-4 p-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="h-4 w-4 text-[var(--color-accent-amber)]" />
                  <span className="text-sm font-medium text-[var(--color-text-primary)]">
                    {currentBooking.guest.name}
                  </span>
                </div>
                <div className="text-xs text-[var(--color-text-secondary)] space-y-1">
                  <p>Party of {currentBooking.people} &middot; {currentBooking.duration}min</p>
                  <p>{currentBooking.time}</p>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-[var(--color-bg-overlay)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--color-accent-amber)] transition-all duration-1000"
                    style={{ width: `${getDurationProgress(currentBooking.dateTime, currentBooking.duration)}%` }}
                  />
                </div>
              </div>
            )}

            <Button variant="primary" size="sm" onClick={onNewBooking} className="w-full">
              New Booking
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
