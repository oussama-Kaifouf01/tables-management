import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/Input'
import type { UseFormRegister, FieldErrors } from 'react-hook-form'

interface GuestFieldsProps {
  register: UseFormRegister<any>
  errors: FieldErrors<any>
}

export function GuestFields({ register, errors }: GuestFieldsProps) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-medium text-[var(--color-text-secondary)]">Guest Information</h4>
      <Input
        label={t('guest.name')}
        placeholder={t('guest.name')}
        error={(errors?.guest as any)?.name?.message ? t('guest.nameRequired') : undefined}
        {...register('guest.name')}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={t('guest.email')}
          type="email"
          placeholder="email@example.com"
          error={(errors?.guest as any)?.email?.message as string}
          {...register('guest.email')}
        />
        <Input
          label={t('guest.phone')}
          placeholder="+1 234 567 890"
          {...register('guest.phone')}
        />
      </div>
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
          <input type="checkbox" className="rounded accent-[var(--color-accent-amber)]" {...register('guest.notificationSms')} />
          {t('guest.notifyBySms')}
        </label>
        <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] cursor-pointer">
          <input type="checkbox" className="rounded accent-[var(--color-accent-amber)]" {...register('guest.notificationEmail')} />
          {t('guest.notifyByEmail')}
        </label>
      </div>
    </div>
  )
}
