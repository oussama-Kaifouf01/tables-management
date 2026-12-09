import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import type { BookingCustomField } from '@/lib/types/booking'

interface CustomFieldRendererProps {
  fields: BookingCustomField[]
}

export function CustomFieldRenderer({ fields }: CustomFieldRendererProps) {
  useUiLanguage()

  if (!fields.length) return null

  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium text-[var(--color-text-secondary)]">{translateUi("Custom Fields")}</h4>
      {fields.map((f) => (
        <div key={f.id} className="flex items-center justify-between py-1.5 border-b border-[var(--color-border-subtle)] last:border-0">
          <span className="text-sm text-[var(--color-text-secondary)]">{f.label}</span>
          <span className="text-sm text-[var(--color-text-primary)]">
            {f.multipleChoiceValueName ?? String(f.value ?? '—')}
          </span>
        </div>
      ))}
    </div>
  )
}
