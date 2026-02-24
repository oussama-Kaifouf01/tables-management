import { useCallback } from 'react'
import type { DragEndEvent } from '@dnd-kit/core'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'

export function useFloorPlanDrag() {
  const { setPosition, zoom } = useFloorPlanStore()

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, delta } = event
      if (!delta) return

      const id = String(active.id)
      const store = useFloorPlanStore.getState()
      const current = store.positions[id] ?? { x: 0, y: 0 }

      setPosition(id, {
        x: current.x + delta.x / zoom,
        y: current.y + delta.y / zoom,
      })
    },
    [setPosition, zoom],
  )

  return { handleDragEnd }
}
