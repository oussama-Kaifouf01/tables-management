import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { GripVertical, Plus, Trash2, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { useCustomFields, useCreateCustomField, useUpdateCustomField, useDeleteCustomField, useCreateChoiceOption, useDeleteChoiceOption } from '@/lib/queries/useCustomFields'
import { slideInRight, fadeInUp } from '@/lib/motion'
import type { CustomField } from '@/lib/types/customField'

const fieldSchema = z.object({
  name: z.string().min(1),
  label: z.string().min(1),
  helptext: z.string().optional(),
  type: z.enum(['string', 'number', 'checkbox', 'radio', 'selector']),
  isRequired: z.boolean(),
  showAsBadge: z.boolean(),
  badgeColor: z.string().optional(),
})

type FieldForm = z.infer<typeof fieldSchema>

export default function CustomFieldsPage() {
  useUiLanguage()

  const { t } = useTranslation()
  const { data: resp, isLoading } = useCustomFields()
  const fields = resp?.data ?? []
  const [selected, setSelected] = useState<CustomField | null>(null)
  const [showNew, setShowNew] = useState(false)
  const createField = useCreateCustomField()
  const updateField = useUpdateCustomField()
  const deleteField = useDeleteCustomField()
  const createOption = useCreateChoiceOption()
  const deleteOption = useDeleteChoiceOption()
  const [newOption, setNewOption] = useState('')

  useEffect(() => {
    if (!selected) return
    const liveSelected = fields.find((field) => field.documentId === selected.documentId)
    if (!liveSelected) {
      setSelected(null)
      return
    }
    if (liveSelected !== selected) setSelected(liveSelected)
  }, [fields, selected])

  const { register, handleSubmit, reset, formState: { errors } } = useForm<FieldForm>({
    resolver: zodResolver(fieldSchema),
    defaultValues: selected
      ? { name: selected.name, label: selected.label, helptext: selected.helptext, type: selected.type, isRequired: selected.isRequired, showAsBadge: selected.showAsBadge, badgeColor: selected.badgeColor }
      : { name: '', label: '', helptext: '', type: 'string', isRequired: false, showAsBadge: false, badgeColor: '' },
  })

  const handleEdit = (field: CustomField) => {
    setSelected(field)
    setShowNew(false)
    reset({ name: field.name, label: field.label, helptext: field.helptext, type: field.type, isRequired: field.isRequired, showAsBadge: field.showAsBadge, badgeColor: field.badgeColor })
  }

  const onSubmit = (data: FieldForm) => {
    if (selected) {
      updateField.mutate({ documentId: selected.documentId, ...data } as any, { onSuccess: () => setSelected(null) })
    } else {
      createField.mutate({ ...data, bookosId: `cf-${Date.now()}`, sortIndex: fields.length, activeFlows: ['booking'], defaultOnAllOpeningHours: true } as any, {
        onSuccess: () => { setShowNew(false); reset() },
      })
    }
  }

  const showPanel = !!selected || showNew

  if (isLoading) {
    return (
      <div>
        <PageHeader title={t('customFields.title')} description={t('customFields.description')} />
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={56} />)}</div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={t('customFields.title')}
        description={t('customFields.description')}
        actions={<Button onClick={() => { setShowNew(true); setSelected(null); reset({ name: '', label: '', helptext: '', type: 'string', isRequired: false, showAsBadge: false, badgeColor: '' }) }}><Plus className="h-4 w-4" /> {t('customFields.addField')}</Button>}
      />

      <div className="flex gap-6">
        <div className="flex-1 space-y-2">
          {fields.length === 0 ? (
            <div className="text-center py-12 text-[var(--color-text-muted)]">{t('customFields.noFieldsYet')}</div>
          ) : (
            fields.map((f) => (
              <motion.button
                key={f.id}
                {...fadeInUp}
                onClick={() => handleEdit(f)}
                className={`flex items-center gap-3 w-full p-3 rounded-[var(--radius-md)] border transition-colors text-left cursor-pointer ${
                  selected?.id === f.id ? 'bg-[var(--color-accent-amber-dim)] border-[var(--color-accent-amber)]/20' : 'bg-[var(--color-bg-surface)] border-[var(--color-border-subtle)] hover:border-[var(--color-border-default)]'
                }`}
              >
                <GripVertical className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[var(--color-text-primary)]">{f.label}</span>
                    <Badge>{f.type}</Badge>
                    {f.isRequired && <Badge variant="red">{translateUi("Required")}</Badge>}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">{f.name}</p>
                </div>
              </motion.button>
            ))
          )}
        </div>

        <AnimatePresence>
          {showPanel && (
            <motion.div {...slideInRight} className="w-96 shrink-0">
              <Card>
                <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)]">
                  <h3 className="font-display font-semibold text-[var(--color-text-primary)]">
                    {selected ? t('customFields.editField') : t('customFields.newField')}
                  </h3>
                  <button onClick={() => { setSelected(null); setShowNew(false) }} className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <CardContent className="pt-4">
                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
                    <Input label={t('customFields.internalName')} error={errors.name?.message} {...register('name')} />
                    <Input label={t('customFields.label')} error={errors.label?.message} {...register('label')} />
                    <Input label={t('customFields.helpText')} {...register('helptext')} />
                    <Select label={t('customFields.type')} options={[
                      { value: 'string', label: t('customFields.types.string') },
                      { value: 'number', label: t('customFields.types.number') },
                      { value: 'checkbox', label: t('customFields.types.checkbox') },
                      { value: 'radio', label: t('customFields.types.radio') },
                      { value: 'selector', label: t('customFields.types.selector') },
                    ]} {...register('type')} />
                    <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
                      <input type="checkbox" className="accent-[var(--color-accent-amber)]" {...register('isRequired')} /> {t('customFields.required')}
                    </label>
                    <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
                      <input type="checkbox" className="accent-[var(--color-accent-amber)]" {...register('showAsBadge')} /> {t('customFields.showAsBadge')}
                    </label>

                    {selected && ['checkbox', 'radio', 'selector'].includes(selected.type) && (
                      <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-2">
                        <h4 className="text-sm font-medium text-[var(--color-text-secondary)]">{t('customFields.options')}</h4>
                        {selected.choiceOptions?.map((opt) => (
                          <div key={opt.id} className="flex items-center gap-2">
                            <span className="flex-1 text-sm text-[var(--color-text-primary)]">{opt.name}</span>
                            <button onClick={() => deleteOption.mutate(opt.documentId)} className="text-[var(--color-accent-red)] hover:opacity-80"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <input
                            value={newOption}
                            onChange={(e) => setNewOption(e.target.value)}
                            placeholder={t('customFields.newOption')}
                            className="flex-1 h-8 px-2 rounded-[var(--radius-sm)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] border border-[var(--color-border-default)] focus:outline-none"
                          />
                          <Button size="sm" variant="secondary" type="button" onClick={() => {
                            if (newOption) {
                              createOption.mutate({ name: newOption, bookosId: `opt-${Date.now()}`, customField: selected.id })
                              setNewOption('')
                            }
                          }}>{translateUi("Add")}</Button>
                        </div>
                      </div>
                    )}

                    <Button type="submit" className="w-full" loading={createField.isPending || updateField.isPending}>
                      {t('customFields.saveField')}
                    </Button>

                    {selected && (
                      <Button variant="danger" size="sm" className="w-full" type="button" onClick={() => deleteField.mutate(selected.documentId, { onSuccess: () => setSelected(null) })}>
                        <Trash2 className="h-3.5 w-3.5" /> {t('customFields.deleteField')}
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
