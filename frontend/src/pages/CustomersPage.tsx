import { useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { CustomerList } from '@/components/customers/CustomerList'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import type { Customer } from '@/lib/types/customer'

export default function CustomersPage() {
  const [selected, setSelected] = useState<Customer | null>(null)

  return (
    <div>
      <PageHeader title="Customers" description="Guest CRM and history" />
      <div className="flex gap-6 h-[calc(100vh-12rem)]">
        <div className="w-80 shrink-0 rounded-[var(--radius-lg)] bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] overflow-hidden">
          <CustomerList onSelect={setSelected} selectedId={selected?.id ?? null} />
        </div>
        <div className="flex-1">
          {selected ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-full bg-[var(--color-accent-amber-dim)] flex items-center justify-center text-lg font-bold text-[var(--color-accent-amber)]">
                    {selected.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <CardTitle>{selected.name}</CardTitle>
                    <p className="text-sm text-[var(--color-text-muted)]">
                      {selected.emails?.length ? selected.emails.join(', ') : 'No email on file'}
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-[var(--color-text-muted)]">ID:</span>
                    <Badge>{selected.bookosId}</Badge>
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Booking history and feedback will appear here once connected to the API.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="flex items-center justify-center h-full text-[var(--color-text-muted)]">
              Select a customer to view details
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
