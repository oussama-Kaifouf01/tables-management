import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import { DraggableTable } from './DraggableTable'
import { getShape } from './TableShapeRenderer'
import type { TableCombination, TableState } from '@/lib/types/table'

const PADDING = 12
const HEADER_H = 24

interface CombinationContainerProps {
  combo: TableCombination
  areaId: string
  tableStates: Map<number, { state: TableState; guestName?: string }>
}

export function CombinationContainer({ combo, areaId, tableStates }: CombinationContainerProps) {
  const { positions, mode } = useFloorPlanStore()
  const comboTables = combo.tables ?? []

  // Compute bounding box of all tables in this combo
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const t of comboTables) {
    const pos = positions[String(t.id)]
    if (!pos) continue
    const { width, height } = getShape(t.seatsMax, t.shape)
    if (pos.x < minX) minX = pos.x
    if (pos.y < minY) minY = pos.y
    if (pos.x + width > maxX) maxX = pos.x + width
    if (pos.y + height > maxY) maxY = pos.y + height
  }

  if (!isFinite(minX)) return null

  const containerW = maxX - minX + PADDING * 2
  const containerH = maxY - minY + PADDING * 2 + HEADER_H

  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({
    id: `combo-${combo.id}`,
    data: { areaId, tableIds: comboTables.map((t) => t.id) },
    disabled: mode === 'live',
  })

  return (
    <div
      ref={setNodeRef}
      data-table-node
      style={{
        position: 'absolute',
        left: minX - PADDING,
        top: minY - PADDING - HEADER_H,
        width: containerW,
        height: containerH,
        transform: CSS.Translate.toString(transform),
        zIndex: isDragging ? 50 : 2,
        opacity: isDragging ? 0.85 : 1,
        cursor: mode === 'live' ? 'default' : 'grab',
      }}
      {...listeners}
      {...attributes}
    >
      {/* Dashed green frame */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          border: '2px dashed rgba(74,222,128,0.45)',
          borderRadius: 10,
          backgroundColor: 'rgba(74,222,128,0.04)',
          pointerEvents: 'none',
        }}
      />
      {/* Combo label */}
      <span
        style={{
          position: 'absolute',
          top: 5,
          left: PADDING,
          fontSize: 10,
          fontWeight: 600,
          letterSpacing: '0.05em',
          color: 'rgba(74,222,128,0.75)',
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        {combo.name} · {combo.seatsMax}p
      </span>
      {/* Individual tables at relative positions */}
      {comboTables.map((t) => {
        const pos = positions[String(t.id)]
        if (!pos) return null
        const { state, guestName } = tableStates.get(t.id) ?? { state: 'available' as const }
        return (
          <DraggableTable
            key={t.id}
            table={t}
            state={state}
            guestName={guestName}
            areaId={areaId}
            overridePos={{ x: pos.x - minX + PADDING, y: pos.y - minY + PADDING + HEADER_H }}
          />
        )
      })}
    </div>
  )
}
