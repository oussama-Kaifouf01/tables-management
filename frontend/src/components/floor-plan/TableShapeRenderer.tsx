import { cn } from '@/lib/utils'
import type { TableState } from '@/lib/types/table'

interface TableShapeRendererProps {
  name: string
  seatsMax: number
  state: TableState
  guestName?: string
  isSelected: boolean
  className?: string
}

const stateStyles: Record<TableState, string> = {
  available: 'bg-[var(--color-bg-elevated)] border-[var(--color-accent-green)]/30 shadow-[0_0_12px_rgba(122,158,126,0.15)]',
  occupied: 'bg-[var(--color-accent-amber-dim)] border-[var(--color-accent-amber)]/40 shadow-[0_0_16px_rgba(232,168,56,0.2)]',
  reserved: 'bg-[var(--color-bg-elevated)] border-[var(--color-accent-amber)]/50 animate-pulse-glow',
  waitlist: 'bg-[var(--color-bg-elevated)] border-dashed border-orange-400/40 animate-pulse-glow',
  not_bookable: 'bg-[var(--color-bg-overlay)] border-[var(--color-border-subtle)] opacity-50',
}

function getShape(seatsMax: number): { width: number; height: number; borderRadius: string } {
  if (seatsMax <= 2) return { width: 56, height: 56, borderRadius: '50%' }
  if (seatsMax <= 4) return { width: 64, height: 64, borderRadius: 'var(--radius-lg)' }
  if (seatsMax <= 8) return { width: 96, height: 64, borderRadius: 'var(--radius-lg)' }
  return { width: 112, height: 72, borderRadius: '50%' }
}

export function TableShapeRenderer({
  name,
  seatsMax,
  state,
  guestName,
  isSelected,
  className,
}: TableShapeRendererProps) {
  const shape = getShape(seatsMax)

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center border-2 transition-all duration-200 cursor-pointer select-none',
        stateStyles[state],
        isSelected && 'ring-2 ring-[var(--color-accent-amber)] ring-offset-2 ring-offset-[var(--color-bg-base)]',
        className,
      )}
      style={{
        width: shape.width,
        height: shape.height,
        borderRadius: shape.borderRadius,
        boxShadow: isSelected ? `0 0 20px rgba(232,168,56,0.3)` : undefined,
      }}
    >
      <span className="text-xs font-semibold text-[var(--color-text-primary)] leading-none">{name}</span>
      <span className="text-[10px] text-[var(--color-text-muted)] mt-0.5">{seatsMax}p</span>
      {guestName && state === 'occupied' && (
        <span className="text-[9px] text-[var(--color-accent-amber)] truncate max-w-[80%] mt-0.5">
          {guestName}
        </span>
      )}
    </div>
  )
}
