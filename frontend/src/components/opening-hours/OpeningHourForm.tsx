import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { slideInRight } from '@/lib/motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useCreateOpeningHour, useUpdateOpeningHour } from '@/lib/queries/useOpeningHours'
import type { OpeningHour } from '@/lib/types/openingHour'

const schema = z.object({
  mode: z.enum(['restaurant', 'takeaway']),
  day: z.coerce.number().min(1).max(7),
  open: z.coerce.number(),
  close: z.coerce.number(),
  maxBookings: z.coerce.number().min(0),
  maxGuests: z.coerce.number().min(0),
  seatingActive: z.boolean(),
  seatingInterval: z.coerce.number().optional(),
  seatingDuration: z.coerce.number().optional(),
  useWaitlist: z.boolean(),
  paymentActive: z.boolean(),
  note: z.string().optional(),
})

type FormData = z.infer<typeof schema>

interface OpeningHourFormProps {
  open: boolean
  onClose: () => void
  hour?: OpeningHour | null
  defaultDay?: number
}

export function OpeningHourForm({ open, onClose, hour, defaultDay }: OpeningHourFormProps) {
  const isEdit = !!hour
  const create = useCreateOpeningHour()
  const update = useUpdateOpeningHour()

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(schema) as any,
    defaultValues: hour
      ? { mode: hour.mode, day: hour.day, open: hour.open, close: hour.close, maxBookings: hour.maxBookings, maxGuests: hour.maxGuests, seatingActive: hour.seatingActive, seatingInterval: hour.seatingInterval, seatingDuration: hour.seatingDuration, useWaitlist: hour.useWaitlist, paymentActive: hour.paymentActive, note: hour.note ?? '' }
      : { mode: 'restaurant', day: defaultDay ?? 1, open: 1100, close: 2200, maxBookings: 0, maxGuests: 0, seatingActive: false, seatingInterval: 15, seatingDuration: 90, useWaitlist: false, paymentActive: false, note: '' },
  })

  const onSubmit = (data: any) => {
    if (isEdit && hour) {
      update.mutate({ documentId: hour.documentId, ...data } as any, { onSuccess: onClose })
    } else {
      create.mutate({ ...data, bookosId: `oh-${Date.now()}`, special: false } as any, { onSuccess: onClose })
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
          <motion.div {...slideInRight} className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] z-50 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)]">
              <h3 className="font-display font-semibold text-[var(--color-text-primary)]">{isEdit ? 'Edit Hours' : 'Add Hours'}</h3>
              <button onClick={onClose} className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-4 space-y-4">
              <Select label="Mode" options={[{ value: 'restaurant', label: 'Restaurant' }, { value: 'takeaway', label: 'Takeaway' }]} {...register('mode')} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Open (HHMM)" type="number" {...register('open')} error={errors.open?.message} />
                <Input label="Close (HHMM)" type="number" {...register('close')} error={errors.close?.message} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Max Bookings" type="number" {...register('maxBookings')} />
                <Input label="Max Guests" type="number" {...register('maxGuests')} />
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
                  <input type="checkbox" className="accent-[var(--color-accent-amber)]" {...register('seatingActive')} /> Seating active
                </label>
                <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
                  <input type="checkbox" className="accent-[var(--color-accent-amber)]" {...register('useWaitlist')} /> Use waitlist
                </label>
                <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
                  <input type="checkbox" className="accent-[var(--color-accent-amber)]" {...register('paymentActive')} /> Payment required
                </label>
              </div>
              <Input label="Note" {...register('note')} />
              <Button type="submit" className="w-full" loading={create.isPending || update.isPending}>
                {isEdit ? 'Update' : 'Create'}
              </Button>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
