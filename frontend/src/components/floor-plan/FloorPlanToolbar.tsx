import { useRef } from 'react'
import {
  Grid3X3, ZoomIn, ZoomOut, Save, Plus, Eye, Pencil,
  MapPin, RotateCcw, ChevronLeft, ChevronRight,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'
import { useFloorPlanStore } from '@/lib/store/useFloorPlanStore'
import { format } from 'date-fns'

interface FloorPlanToolbarProps {
  onSave: () => void
  onAddTable: () => void
  onAddArea: () => void
  saving: boolean
  dirty: boolean
  bookingDates: string[]
  bookingHours: number[]
  // Date layout editing
  editingTimeAllDay: boolean
  editingTimeStart: string
  editingTimeEnd: string
  onTimeAllDayChange: (v: boolean) => void
  onTimeStartChange: (v: string) => void
  onTimeEndChange: (v: string) => void
  onLayoutDateSelect: (date: string | 'default') => void
  onResetToDefault: () => void
  resolvedLayoutName: string | null
}

interface ScrollRowProps {
  label: string
  empty: string
  isEmpty: boolean
  children: React.ReactNode
}

function ScrollRow({ label, empty, isEmpty, children }: ScrollRowProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  const scroll = (dir: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: dir === 'left' ? -120 : 120, behavior: 'smooth' })
  }

  return (
    <div className="flex items-center gap-1 min-w-0">
      <span className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider mr-1 shrink-0">
        {label}
      </span>
      <button
        onClick={() => scroll('left')}
        className="shrink-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors cursor-pointer"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <div
        ref={scrollRef}
        className="flex items-center gap-1 overflow-x-auto"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {isEmpty ? (
          <span className="text-[10px] text-[var(--color-text-muted)] italic px-1 whitespace-nowrap">
            {empty}
          </span>
        ) : (
          children
        )}
      </div>
      <button
        onClick={() => scroll('right')}
        className="shrink-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors cursor-pointer"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export function FloorPlanToolbar({
  onSave,
  onAddTable,
  onAddArea,
  saving,
  dirty,
  bookingDates,
  bookingHours,
  editingTimeAllDay,
  editingTimeStart,
  editingTimeEnd,
  onTimeAllDayChange,
  onTimeStartChange,
  onTimeEndChange,
  onLayoutDateSelect,
  onResetToDefault,
  resolvedLayoutName,
}: FloorPlanToolbarProps) {
  const {
    snapToGrid, toggleSnap, zoom, setZoom,
    mode, setMode,
    timelineDate, setTimelineDate,
    timelineHour, setTimelineHour,
    isEditingDateLayout,
  } = useFloorPlanStore()

  const today = format(new Date(), 'yyyy-MM-dd')

  const saveLabel = isEditingDateLayout
    ? `Save for ${format(new Date(timelineDate + 'T12:00:00'), 'MMM d')}`
    : 'Save Default'

  return (
    <div className="flex flex-col bg-[var(--color-bg-surface)] border-b border-[var(--color-border-subtle)]">
      {/* Main toolbar row */}
      <div className="flex items-center gap-2 p-3 flex-wrap">
        {/* Live / Layout toggle */}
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
          <Button variant={snapToGrid ? 'secondary' : 'ghost'} size="icon-sm" onClick={toggleSnap}>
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

        {mode === 'layout' ? (
          <>
            {isEditingDateLayout ? (
              /* Date-specific editing controls */
              <>
                <Tooltip content="Discard changes and reload the default positions for this date">
                  <Button variant="ghost" size="sm" onClick={onResetToDefault}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reset to Default
                  </Button>
                </Tooltip>
                <Button variant="primary" size="sm" onClick={onSave} loading={saving} disabled={!dirty}>
                  <Save className="h-3.5 w-3.5" /> {saveLabel}
                </Button>
              </>
            ) : (
              /* Default layout editing controls */
              <>
                <Button variant="secondary" size="sm" onClick={onAddArea}>
                  <MapPin className="h-3.5 w-3.5" /> Add Area
                </Button>
                <Button variant="secondary" size="sm" onClick={onAddTable}>
                  <Plus className="h-3.5 w-3.5" /> Add Table
                </Button>
                <Button variant="primary" size="sm" onClick={onSave} loading={saving} disabled={!dirty}>
                  <Save className="h-3.5 w-3.5" /> Save Default
                </Button>
              </>
            )}
          </>
        ) : (
          /* Live mode: resolved layout badge */
          <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
            <span>
              Layout:{' '}
              <span className="text-[var(--color-text-secondary)] font-medium">
                {resolvedLayoutName ?? 'Default'}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Timeline / date row */}
      <div className="flex items-center gap-4 px-3 pb-2">
        {/* Date scroller */}
        <ScrollRow label="Day" empty="" isEmpty={false}>
          {mode === 'layout' && (
            /* "Default" pill — only in layout mode, selecting it exits date-edit mode */
            <button
              onClick={() => onLayoutDateSelect('default')}
              className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !isEditingDateLayout
                  ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              Default
            </button>
          )}

          {mode === 'live' && (
            /* "Today" pill — only in live mode */
            <button
              onClick={() => setTimelineDate(today)}
              className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                timelineDate === today
                  ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              Today
            </button>
          )}

          {/* Date picker — pick any future date in both modes */}
          <input
            type="date"
            min={today}
            value={
              mode === 'layout'
                ? (isEditingDateLayout && !bookingDates.includes(timelineDate) ? timelineDate : '')
                : (!bookingDates.includes(timelineDate) && timelineDate !== today ? timelineDate : '')
            }
            onChange={(e) => {
              if (!e.target.value) return
              mode === 'layout' ? onLayoutDateSelect(e.target.value) : setTimelineDate(e.target.value)
            }}
            title="Pick a date"
            className="text-[10px] bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] border border-[var(--color-border-subtle)] rounded-full px-2 py-1 cursor-pointer hover:text-[var(--color-text-secondary)] transition-colors"
            style={{ colorScheme: 'dark' }}
          />

          {/* Date pills — both modes, click behavior differs */}
          {(mode === 'live' ? bookingDates.filter((d) => d !== today) : bookingDates).map((d) => {
            const isActive = mode === 'live' ? d === timelineDate : (isEditingDateLayout && d === timelineDate)
            const dayLabel = format(new Date(d + 'T12:00:00'), 'EEE d MMM')
            return (
              <button
                key={d}
                onClick={() =>
                  mode === 'layout' ? onLayoutDateSelect(d) : setTimelineDate(d)
                }
                className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                }`}
              >
                {dayLabel}
              </button>
            )
          })}
        </ScrollRow>

        <div className="w-px h-5 bg-[var(--color-border-subtle)] shrink-0" />

        {/* Time row — differs by mode and context */}
        {mode === 'live' ? (
          /* Live: hour scroller showing booking hours */
          <ScrollRow label="Time" empty="No bookings on this day" isEmpty={false}>
            <button
              onClick={() => setTimelineHour(null)}
              className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                timelineHour === null
                  ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              All day
            </button>
            {bookingHours.map((h) => {
              const isActive = h === timelineHour
              return (
                <button
                  key={h}
                  onClick={() => setTimelineHour(h)}
                  className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                      : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
                  }`}
                >
                  {String(h).padStart(2, '0')}:00
                </button>
              )
            })}
          </ScrollRow>
        ) : isEditingDateLayout ? (
          /* Layout + date editing: time range selector for the override */
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[var(--color-text-muted)] uppercase tracking-wider shrink-0">Time</span>
            <button
              onClick={() => onTimeAllDayChange(!editingTimeAllDay)}
              className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                editingTimeAllDay
                  ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              All day
            </button>
            {!editingTimeAllDay && (
              <div className="flex items-center gap-1">
                <input
                  type="time"
                  value={editingTimeStart}
                  onChange={(e) => onTimeStartChange(e.target.value)}
                  className="text-[10px] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] border border-[var(--color-border-subtle)] rounded-[var(--radius-sm)] px-1.5 py-1 cursor-pointer"
                />
                <span className="text-[10px] text-[var(--color-text-muted)]">→</span>
                <input
                  type="time"
                  value={editingTimeEnd}
                  onChange={(e) => onTimeEndChange(e.target.value)}
                  className="text-[10px] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)] border border-[var(--color-border-subtle)] rounded-[var(--radius-sm)] px-1.5 py-1 cursor-pointer"
                />
              </div>
            )}
          </div>
        ) : (
          /* Layout + default editing: show booking hours as read-only reference */
          <ScrollRow label="Time" empty="No bookings on this day" isEmpty={false}>
            {bookingHours.length === 0 ? (
              <span className="text-[10px] text-[var(--color-text-muted)] italic px-1">No bookings on this day</span>
            ) : (
              bookingHours.map((h) => (
                <span
                  key={h}
                  className="px-2 py-1 rounded-full text-[10px] font-medium bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)] whitespace-nowrap"
                >
                  {String(h).padStart(2, '0')}:00
                </span>
              ))
            )}
          </ScrollRow>
        )}
      </div>
    </div>
  )
}
