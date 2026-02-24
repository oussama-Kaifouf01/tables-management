import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { TableShapeRenderer } from './TableShapeRenderer'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import type { Table, TableState } from '@/lib/types/table'

interface DraggableTableProps {
  table: Table
  state: TableState
  guestName?: string
}

export function DraggableTable({ table, state, guestName }: DraggableTableProps) {
  const { positions, selectedTableId, selectTable, mode } = useFloorPlanStore()
  const pos = positions[String(table.id)] ?? { x: 0, y: 0 }
  const isSelected = selectedTableId === String(table.id)

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: String(table.id),
    disabled: mode === 'live',
  })

  const style: React.CSSProperties = {
    position: 'absolute',
    left: pos.x,
    top: pos.y,
    transform: CSS.Translate.toString(transform),
    zIndex: isDragging ? 50 : isSelected ? 10 : 1,
    opacity: isDragging ? 0.8 : 1,
    transition: isDragging ? 'none' : 'opacity 0.2s',
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation()
        selectTable(isSelected ? null : String(table.id))
      }}
    >
      <TableShapeRenderer
        name={table.name}
        seatsMax={table.seatsMax}
        state={state}
        guestName={guestName}
        isSelected={isSelected}
      />
    </div>
  )
}
