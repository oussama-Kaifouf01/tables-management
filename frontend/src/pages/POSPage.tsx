import { ShoppingCart, Receipt, Package, CreditCard } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'

export default function POSPage() {
  return (
    <div>
      <PageHeader title="POS System" description="Offline-first point-of-sale" />
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-500/10">
                <ShoppingCart className="h-4 w-4 text-green-400" />
              </div>
              Point of Sale
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">
              A full point-of-sale system built into your dashboard. Manage menus, take table
              orders, process payments, and keep operating even when offline — syncs automatically
              when back online.
            </p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { icon: Package, label: 'Menu Management', desc: 'Items & categories' },
                { icon: Receipt, label: 'Table Orders', desc: 'Linked to floor plan' },
                { icon: CreditCard, label: 'Payments', desc: 'Multiple methods' },
              ].map(({ icon: Icon, label, desc }) => (
                <div
                  key={label}
                  className="p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-center"
                >
                  <Icon className="h-5 w-5 text-green-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-[var(--color-text-primary)]">{label}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">{desc}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-4">
              <p className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide mb-1">
                Status
              </p>
              <p className="text-sm text-[var(--color-text-muted)]">
                POS interface and order management coming soon.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
