import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { slideInRight } from '@/lib/motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { GuestFields } from './GuestFields'
import { useCreateBooking, useUpdateBooking } from '@/lib/queries/useBookings'
import type { Booking } from '@/lib/types/booking'

const bookingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  people: z.coerce.number().int().min(1).max(100),
  duration: z.coerce.number().int().min(15).max(480),
  status: z.enum(['request', 'approved', 'arrived', 'seated', 'left', 'no_show', 'canceled', 'waitlist']),
  guest: z.object({
    name: z.string().min(1, 'Guest name is required'),
    email: z.string().email().optional().or(z.literal('')),
    phone: z.string().optional(),
    notificationSms: z.boolean(),
    notificationEmail: z.boolean(),
  }),
})

type BookingFormData = z.infer<typeof bookingSchema>

interface BookingFormProps {
  open: boolean
  onClose: () => void
  booking?: Booking | null
}

export function BookingForm({ open, onClose, booking }: BookingFormProps) {
  const isEdit = !!booking
  const createBooking = useCreateBooking()
  const updateBooking = useUpdateBooking()

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(bookingSchema) as any,
    defaultValues: booking
      ? {
          date: booking.date,
          time: booking.time,
          people: booking.people,
          duration: booking.duration,
          status: booking.status,
          guest: {
            name: booking.guest.name,
            email: booking.guest.email ?? '',
            phone: booking.guest.phone ?? '',
            notificationSms: booking.guest.notificationSms,
            notificationEmail: booking.guest.notificationEmail,
          },
        }
      : {
          date: new Date().toISOString().slice(0, 10),
          time: '19:00',
          people: 2,
          duration: 90,
          status: 'request',
          guest: { name: '', email: '', phone: '', notificationSms: false, notificationEmail: false },
        },
  })

  const onSubmit = (data: any) => {
    if (isEdit && booking) {
      updateBooking.mutate({ id: booking.id, ...data } as any, { onSuccess: onClose })
    } else {
      createBooking.mutate({ ...data, bookosId: `manual-${Date.now()}` } as any, { onSuccess: onClose })
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-40"
            onClick={onClose}
          />
          <motion.div
            {...slideInRight}
            className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] z-50 flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)]">
              <h3 className="font-display font-semibold text-[var(--color-text-primary)]">
                {isEdit ? 'Edit Booking' : 'New Booking'}
              </h3>
              <button onClick={onClose} className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Input label="Date" type="date" error={errors.date?.message} {...register('date')} />
                <Input label="Time" type="time" error={errors.time?.message} {...register('time')} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Guests" type="number" error={errors.people?.message} {...register('people')} />
                <Input label="Duration (min)" type="number" error={errors.duration?.message} {...register('duration')} />
              </div>
              <Select
                label="Status"
                options={[
                  { value: 'request', label: 'Request' },
                  { value: 'approved', label: 'Confirmed' },
                  { value: 'arrived', label: 'Arrived' },
                  { value: 'seated', label: 'Seated' },
                  { value: 'left', label: 'Left' },
                  { value: 'no_show', label: 'No Show' },
                  { value: 'canceled', label: 'Canceled' },
                  { value: 'waitlist', label: 'Waitlist' },
                ]}
                error={errors.status?.message}
                {...register('status')}
              />

              <div className="border-t border-[var(--color-border-subtle)] pt-4">
                <GuestFields register={register} errors={errors} />
              </div>

              <div className="pt-4">
                <Button type="submit" className="w-full" loading={createBooking.isPending || updateBooking.isPending}>
                  {isEdit ? 'Update Booking' : 'Create Booking'}
                </Button>
              </div>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
