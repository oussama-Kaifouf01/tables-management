import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import { DraggableTable } from './DraggableTable'
import { AreaLayer } from './AreaLayer'
import type { Area } from '@/lib/types/area'
import type { Table, TableState } from '@/lib/types/table'
import type { Booking } from '@/lib/types/booking'
import { useMemo } from 'react'
import { isWithinMinutes } from '@/lib/utils/date'
import type { BookingStatus } from '@/lib/types/booking'

interface FloorPlanCanvasProps {
  areas: Area[]
  tables: Table[]
  bookings: Booking[]
  onDragEnd: (event: DragEndEvent) => void
}

function getTableState(table: Table, bookings: Booking[]): { state: TableState; guestName?: string } {
  if (!table.bookable) return { state: 'not_bookable' }

  const tableBookings = bookings.filter((b) =>
    b.bookingTables?.some((bt) => bt.table?.id === table.id),
  )

  const occupiedStatuses: BookingStatus[] = ['arrived', 'seated']
  const occupied = tableBookings.find((b) => occupiedStatuses.includes(b.status))
  if (occupied) return { state: 'occupied', guestName: occupied.guest.name }

  const waitlisted = tableBookings.find((b) => b.status === 'waitlist')
  if (waitlisted) return { state: 'waitlist' }

  const reserved = tableBookings.find(
    (b) => b.status === 'approved' && isWithinMinutes(b.dateTime, 30),
  )
  if (reserved) return { state: 'reserved', guestName: reserved.guest.name }

  return { state: 'available' }
}

export function FloorPlanCanvas({ areas, tables, bookings, onDragEnd }: FloorPlanCanvasProps) {
  const { zoom } = useFloorPlanStore()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  )

  const tableStates = useMemo(() => {
    const map = new Map<number, { state: TableState; guestName?: string }>()
    for (const t of tables) {
      map.set(t.id, getTableState(t, bookings))
    }
    return map
  }, [tables, bookings])

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div
        className="relative flex-1 overflow-auto bg-[var(--color-bg-base)]"
        style={{
          backgroundImage: 'radial-gradient(circle, var(--color-border-subtle) 1px, transparent 1px)',
          backgroundSize: `${16 * zoom}px ${16 * zoom}px`,
        }}
      >
        <div
          className="relative"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            minWidth: 1400,
            minHeight: 800,
          }}
        >
          <AreaLayer areas={areas} />

          {tables.map((table) => {
            const { state, guestName } = tableStates.get(table.id) ?? { state: 'available' as const }
            return (
              <DraggableTable
                key={table.id}
                table={table}
                state={state}
                guestName={guestName}
              />
            )
          })}
        </div>
      </div>
    </DndContext>
  )
}
