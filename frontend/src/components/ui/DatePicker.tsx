import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  format, parseISO, addMonths, subMonths,
  startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  eachDayOfInterval, isSameDay, isSameMonth, isToday,
} from 'date-fns'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '@/lib/utils/date'

interface DatePickerProps {
  value: string        // YYYY-MM-DD or ''
  onChange: (val: string) => void
  label?: string
  error?: string
  placeholder?: string
  isDateDisabled?: (date: Date) => boolean
}

export function DatePicker({ value, onChange, label, error, placeholder = 'Select date', isDateDisabled }: DatePickerProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)

  const selected = value ? parseISO(value) : null
  const [viewDate, setViewDate] = useState<Date>(() => selected ?? new Date())

  useEffect(() => {
    if (value) setViewDate(parseISO(value))
  }, [value])

  const updatePos = useCallback(() => {
    if (!buttonRef.current) return
    const r = buttonRef.current.getBoundingClientRect()
    const calendarWidth = 256
    const viewportPad = 8
    const left = Math.min(
      Math.max(r.left, viewportPad),
      Math.max(viewportPad, window.innerWidth - calendarWidth - viewportPad),
    )
    setPos({ top: r.bottom + 6, left, width: r.width })
  }, [])

  const handleOpen = () => {
    updatePos()
    setOpen((o) => !o)
  }

  // Close on outside click or scroll
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (buttonRef.current && !buttonRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onScroll = () => { updatePos() }
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, updatePos])

  const calDays = eachDayOfInterval({
    start: startOfWeek(startOfMonth(viewDate), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(viewDate), { weekStartsOn: 1 }),
  })

  const handleSelect = (day: Date) => {
    if (isDateDisabled?.(day)) return
    onChange(format(day, 'yyyy-MM-dd'))
    setOpen(false)
  }

  const calendar = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.97 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999, width: 256 }}
          className="bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] rounded-[var(--radius-lg)] shadow-2xl p-3 select-none"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Month navigation */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => setViewDate((d) => subMonths(d, 1))}
              aria-label="Previous month"
              className="p-1.5 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">
              {format(viewDate, 'MMMM yyyy', { locale: getDateLocale() })}
            </span>
            <button
              type="button"
              onClick={() => setViewDate((d) => addMonths(d, 1))}
              aria-label="Next month"
              className="p-1.5 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday headers — derived from locale so they translate automatically */}
          <div className="grid grid-cols-7 mb-1">
            {[1,2,3,4,5,6,0].map((dow) => {
              // Get a reference date for that weekday (2021-01-04 = Monday)
              const ref = new Date(2021, 0, 3 + dow) // Jan 3 = Sunday, Jan 4 = Monday, …
              return (
                <div key={dow} className="text-center text-[10px] font-semibold text-[var(--color-text-muted)] py-1 uppercase tracking-wide">
                  {format(ref, 'EEEEE', { locale: getDateLocale() })}
                </div>
              )
            })}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7 gap-y-0.5">
            {calDays.map((day) => {
              const isSelected = selected ? isSameDay(day, selected) : false
              const inMonth = isSameMonth(day, viewDate)
              const today = isToday(day)
              const disabled = isDateDisabled?.(day) ?? false
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => handleSelect(day)}
                  disabled={disabled}
                  title={disabled ? 'Closed' : undefined}
                  className={`h-8 w-8 mx-auto flex items-center justify-center rounded-full text-xs transition-colors ${
                    disabled
                      ? 'text-[var(--color-text-muted)]/30 cursor-not-allowed line-through'
                      : isSelected
                      ? 'bg-[var(--color-accent-amber)] text-black font-bold'
                      : today
                      ? 'border border-[var(--color-accent-amber)]/60 text-[var(--color-accent-amber)] hover:bg-[var(--color-bg-elevated)]'
                      : inMonth
                      ? 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]'
                      : 'text-[var(--color-text-muted)]/40 hover:bg-[var(--color-bg-elevated)]'
                  }`}
                >
                  {format(day, 'd')}
                </button>
              )
            })}
          </div>

          {/* Today shortcut */}
          {!(isDateDisabled?.(new Date())) && (
            <div className="mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
              <button
                type="button"
                onClick={() => handleSelect(new Date())}
                className="w-full text-center text-xs text-[var(--color-text-muted)] hover:text-[var(--color-accent-amber)] transition-colors py-0.5"
              >
                {t('bookings.today')}
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-sm font-medium text-[var(--color-text-secondary)]">{label}</label>
      )}
      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        className={`flex items-center gap-2 h-10 w-full rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] px-3 text-sm border transition-colors text-left ${
          error
            ? 'border-[var(--color-accent-red)]'
            : open
            ? 'border-[var(--color-accent-amber)]/60 ring-1 ring-[var(--color-accent-amber)]/30'
            : 'border-[var(--color-border-default)] hover:border-[var(--color-border-subtle)]'
        }`}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
        <span className={selected ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]'}>
          {selected ? format(selected, 'EEE, MMM d yyyy', { locale: getDateLocale() }) : placeholder}
        </span>
      </button>
      {error && <p className="text-xs text-[var(--color-accent-red)]">{error}</p>}

      {createPortal(calendar, document.body)}
    </div>
  )
}
