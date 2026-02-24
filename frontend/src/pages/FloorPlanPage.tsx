import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import type { DragEndEvent } from '@dnd-kit/core'
import { FloorPlanCanvas } from '@/components/floor-plan/FloorPlanCanvas'
import { FloorPlanToolbar } from '@/components/floor-plan/FloorPlanToolbar'
import { TableDetailPanel } from '@/components/floor-plan/TableDetailPanel'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import { useAppStore } from '@/lib/store/useAppStore'
import { useAreas } from '@/lib/queries/useAreas'
import { useTables, useCreateTable, useBatchUpdateTablePositions } from '@/lib/queries/useTables'
import { useBookings } from '@/lib/queries/useBookings'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { format } from 'date-fns'
import type { Table, TableMetadata } from '@/lib/types/table'

export default function FloorPlanPage() {
  const isMobile = useIsMobile()
  const { activeDate } = useAppStore()
  const { data: areasResp, isLoading: loadingAreas } = useAreas()
  const { data: tablesResp } = useTables()
  const dateStr = format(activeDate, 'yyyy-MM-dd')
  const { data: bookingsResp } = useBookings({ date: dateStr })
  const batchSave = useBatchUpdateTablePositions()
  const createTable = useCreateTable()

  const areas = areasResp?.data ?? []
  const tables = tablesResp?.data ?? []
  const bookings = bookingsResp?.data ?? []

  const {
    positions,
    selectedTableId,
    selectTable,
    setPosition,
    initPositions,
    dirtyIds,
    clearDirty,
    zoom,
  } = useFloorPlanStore()

  // Initialize positions from table metadata (only when table IDs change)
  const prevTableIdsRef = useRef<string>('')
  useEffect(() => {
    const tableIds = tables.map((t) => t.id).sort().join(',')
    if (tableIds === prevTableIdsRef.current || tables.length === 0) return
    prevTableIdsRef.current = tableIds

    const posMap: Record<string, { x: number; y: number }> = {}
    for (const t of tables) {
      const meta = t.metadata as TableMetadata | null
      posMap[String(t.id)] = {
        x: meta?.posX ?? (Math.random() * 600 + 80),
        y: meta?.posY ?? (Math.random() * 400 + 80),
      }
    }
    initPositions(posMap)
  }, [tables, initPositions])

  const selectedTable = useMemo(
    () => tables.find((t) => String(t.id) === selectedTableId) ?? null,
    [tables, selectedTableId],
  )

  const currentBooking = useMemo(() => {
    if (!selectedTable) return null
    return bookings.find(
      (b) =>
        ['arrived', 'seated'].includes(b.status) &&
        b.bookingTables?.some((bt) => bt.table?.id === selectedTable.id),
    ) ?? null
  }, [selectedTable, bookings])

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, delta } = event
      if (!delta) return
      const id = String(active.id)
      const current = positions[id] ?? { x: 0, y: 0 }
      setPosition(id, {
        x: current.x + delta.x / zoom,
        y: current.y + delta.y / zoom,
      })
    },
    [positions, setPosition, zoom],
  )

  const handleSave = useCallback(() => {
    const updates = Array.from(dirtyIds).map((id) => ({
      id: Number(id),
      metadata: {
        posX: Math.round(positions[id]?.x ?? 0),
        posY: Math.round(positions[id]?.y ?? 0),
        rotation: 0,
      },
    }))
    batchSave.mutate(updates, { onSuccess: () => clearDirty() })
  }, [dirtyIds, positions, batchSave, clearDirty])

  // Add table modal
  const [showAddTable, setShowAddTable] = useState(false)
  const [newTableName, setNewTableName] = useState('')
  const [newTableSeats, setNewTableSeats] = useState('4')
  const [newTableArea, setNewTableArea] = useState('')

  const handleAddTable = () => {
    if (!newTableName || !newTableArea) return
    createTable.mutate(
      {
        name: newTableName,
        seatsMin: 1,
        seatsMax: Number(newTableSeats),
        bookable: true,
        bookableOnline: true,
        bookingPriority: 5,
        type: 'single',
        deleted: false,
        area: Number(newTableArea),
        bookosId: `new-${Date.now()}`,
        metadata: { posX: 200, posY: 200, rotation: 0 },
      } as any,
      {
        onSuccess: () => {
          setShowAddTable(false)
          setNewTableName('')
          setNewTableSeats('4')
          setNewTableArea('')
        },
      },
    )
  }

  if (loadingAreas) {
    return (
      <div className="h-[calc(100vh-8rem)]">
        <Skeleton variant="rectangular" height="100%" />
      </div>
    )
  }

  return (
    <div className="h-[calc(100vh-8rem)] flex flex-col -m-6">
      {isMobile && (
        <div className="bg-[var(--color-accent-amber-dim)] px-4 py-2 text-xs text-[var(--color-accent-amber)]">
          Switch to tablet or desktop to edit layout
        </div>
      )}

      <FloorPlanToolbar
        onSave={handleSave}
        onAddTable={() => setShowAddTable(true)}
        saving={batchSave.isPending}
        dirty={dirtyIds.size > 0}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <FloorPlanCanvas
          areas={areas}
          tables={tables}
          bookings={bookings}
          onDragEnd={handleDragEnd}
        />

        <TableDetailPanel
          table={selectedTable}
          currentBooking={currentBooking}
          onClose={() => selectTable(null)}
          onNewBooking={() => {}}
        />
      </div>

      <Modal
        open={showAddTable}
        onClose={() => setShowAddTable(false)}
        title="Add Table"
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Table Name"
            placeholder="e.g. T1, Window 3"
            value={newTableName}
            onChange={(e) => setNewTableName(e.target.value)}
          />
          <Input
            label="Max Seats"
            type="number"
            value={newTableSeats}
            onChange={(e) => setNewTableSeats(e.target.value)}
          />
          <Select
            label="Area"
            placeholder="Select area..."
            value={newTableArea}
            onChange={(e) => setNewTableArea(e.target.value)}
            options={areas.map((a) => ({ value: String(a.id), label: a.name }))}
          />
          <Button
            className="w-full"
            onClick={handleAddTable}
            loading={createTable.isPending}
            disabled={!newTableName || !newTableArea}
          >
            Create Table
          </Button>
        </div>
      </Modal>
    </div>
  )
}
