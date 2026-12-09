import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import type { Customer } from '@/lib/types/customer'
import { fadeInUp } from '@/lib/motion'

interface CustomerCardProps {
  customer: Customer
  isSelected: boolean
  onClick: () => void
}

export function CustomerCard({ customer, isSelected, onClick }: CustomerCardProps) {
  useUiLanguage()

  return (
    <motion.button
      variants={fadeInUp}
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 w-full rounded-[var(--radius-md)] p-3 text-left transition-colors cursor-pointer',
        isSelected
          ? 'bg-[var(--color-accent-amber-dim)] border border-[var(--color-accent-amber)]/20'
          : 'hover:bg-[var(--color-bg-elevated)]',
      )}
    >
      <div className="h-9 w-9 rounded-full bg-[var(--color-bg-elevated)] flex items-center justify-center text-sm font-semibold text-[var(--color-text-primary)] shrink-0">
        {customer.name.charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{customer.name}</p>
        <p className="text-xs text-[var(--color-text-muted)] truncate">
          {customer.emails?.[0] ?? translateUi("No email")}
        </p>
      </div>
    </motion.button>
  )
}
