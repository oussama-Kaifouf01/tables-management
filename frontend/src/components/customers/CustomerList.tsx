import { useState } from 'react'
import { Search, Users } from 'lucide-react'
import { motion } from 'framer-motion'
import { CustomerCard } from './CustomerCard'
import { Skeleton, SkeletonRow } from '@/components/ui/Skeleton'
import { useCustomers } from '@/lib/queries/useCustomers'
import { useDebounce } from '@/hooks/useDebounce'
import { staggerContainer, fadeInUp } from '@/lib/motion'
import type { Customer } from '@/lib/types/customer'

interface CustomerListProps {
  onSelect: (customer: Customer) => void
  selectedId: number | null
}

export function CustomerList({ onSelect, selectedId }: CustomerListProps) {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search)
  const { data: resp, isLoading } = useCustomers(debouncedSearch || undefined)
  const customers = resp?.data ?? []

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-[var(--color-border-subtle)]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-muted)]" />
          <input
            placeholder="Search customers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="space-y-1 p-2">{Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}</div>
        ) : customers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Users className="h-10 w-10 text-[var(--color-text-muted)] mb-3" />
            <p className="text-sm text-[var(--color-text-muted)]">No customers found</p>
          </div>
        ) : (
          <motion.div variants={staggerContainer} initial="initial" animate="animate" className="p-2 space-y-1">
            {customers.map((c) => (
              <CustomerCard key={c.id} customer={c} isSelected={c.id === selectedId} onClick={() => onSelect(c)} />
            ))}
          </motion.div>
        )}
      </div>
    </div>
  )
}
