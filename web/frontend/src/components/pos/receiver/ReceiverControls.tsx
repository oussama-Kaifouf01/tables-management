import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { translateUi as t } from '@/lib/uiTranslation'

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void }) {
  return <fieldset className="space-y-2"><legend className="text-sm font-semibold text-[var(--color-text-secondary)]">{label}</legend><div className="flex flex-wrap gap-2">{options.map(o => <Button key={o.value} size="lg" variant={o.value === value ? 'primary' : 'secondary'} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</Button>)}</div></fieldset>
}
export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return <button type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)} className="flex min-h-14 w-full items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] py-3 text-left"><span><span className="font-semibold">{label}</span>{hint && <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{hint}</span>}</span><span className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${value ? 'bg-[var(--color-accent-amber)]' : 'bg-[var(--color-border-strong)]'}`}><span className={`h-5 w-5 rounded-full bg-white transition-transform ${value ? 'translate-x-5' : ''}`} /></span></button>
}
export function Confirmation({ title, children, busy, onConfirm, onClose }: { title: string; children: ReactNode; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  return <Modal open onClose={() => !busy && onClose()} title={title}><div className="text-[var(--color-text-secondary)]">{children}</div><div className="mt-6 flex justify-end gap-3"><Button size="lg" variant="secondary" disabled={busy} onClick={onClose}>{t('Back')}</Button><Button size="lg" variant="danger" loading={busy} onClick={onConfirm}>{t('Confirm')}</Button></div></Modal>
}
