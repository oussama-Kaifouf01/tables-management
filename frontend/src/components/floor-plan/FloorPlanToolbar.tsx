import { Grid3X3, ZoomIn, ZoomOut, Save, Plus, Eye, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'

interface FloorPlanToolbarProps {
  onSave: () => void
  onAddTable: () => void
  saving: boolean
  dirty: boolean
}

export function FloorPlanToolbar({ onSave, onAddTable, saving, dirty }: FloorPlanToolbarProps) {
  const { snapToGrid, toggleSnap, zoom, setZoom, mode, setMode } = useFloorPlanStore()

  return (
    <div className="flex items-center gap-2 p-3 bg-[var(--color-bg-surface)] border-b border-[var(--color-border-subtle)]">
      <div className="flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-1">
        <button
          onClick={() => setMode('live')}
          className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium transition-colors cursor-pointer ${
            mode === 'live'
              ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
          }`}
        >
          <Eye className="h-3.5 w-3.5 inline mr-1" /> Live
        </button>
        <button
          onClick={() => setMode('layout')}
          className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium transition-colors cursor-pointer ${
            mode === 'layout'
              ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
          }`}
        >
          <Pencil className="h-3.5 w-3.5 inline mr-1" /> Layout
        </button>
      </div>

      <div className="w-px h-6 bg-[var(--color-border-subtle)]" />

      <Tooltip content={snapToGrid ? 'Disable snap' : 'Enable snap'}>
        <Button
          variant={snapToGrid ? 'secondary' : 'ghost'}
          size="icon-sm"
          onClick={toggleSnap}
        >
          <Grid3X3 className="h-4 w-4" />
        </Button>
      </Tooltip>

      <Tooltip content="Zoom out">
        <Button variant="ghost" size="icon-sm" onClick={() => setZoom(zoom - 0.1)}>
          <ZoomOut className="h-4 w-4" />
        </Button>
      </Tooltip>
      <span className="text-xs text-[var(--color-text-muted)] w-10 text-center">
        {Math.round(zoom * 100)}%
      </span>
      <Tooltip content="Zoom in">
        <Button variant="ghost" size="icon-sm" onClick={() => setZoom(zoom + 0.1)}>
          <ZoomIn className="h-4 w-4" />
        </Button>
      </Tooltip>

      <div className="w-px h-6 bg-[var(--color-border-subtle)]" />

      {mode === 'layout' && (
        <>
          <Button variant="secondary" size="sm" onClick={onAddTable}>
            <Plus className="h-3.5 w-3.5" /> Add Table
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onSave}
            loading={saving}
            disabled={!dirty}
          >
            <Save className="h-3.5 w-3.5" /> Save Layout
          </Button>
        </>
      )}
    </div>
  )
}
