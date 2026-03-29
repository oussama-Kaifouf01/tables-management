import { ShoppingCart, UtensilsCrossed, BarChart3 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { useAppStore } from '@/lib/store/useAppStore'
import { useUIStore } from '@/lib/store/useUIStore'
import { POSTablesView } from '@/components/pos/POSTablesView'
import { POSMenuView } from '@/components/pos/POSMenuView'
import { POSReportsView } from '@/components/pos/POSReportsView'

const TABS = [
  { key: 'tables' as const, label: 'Tables', icon: ShoppingCart },
  { key: 'menu' as const, label: 'Menu', icon: UtensilsCrossed },
  { key: 'reports' as const, label: 'Reports', icon: BarChart3 },
]

export default function POSPage() {
  const featurePOS = useAppStore((s) => s.featurePOS)
  const posTab = useUIStore((s) => s.posTab)
  const setPosTab = useUIStore((s) => s.setPosTab)

  if (!featurePOS) {
    return (
      <div>
        <PageHeader title="POS System" description="Point-of-sale for your restaurant" />
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-500/10">
                <ShoppingCart className="h-4 w-4 text-green-400" />
              </div>
              POS Not Enabled
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-[var(--color-text-secondary)]">
              The POS module is not enabled for your account. Contact support to activate it.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader title="POS System" description="Table orders, menu, and reports" />

      {/* Tab bar */}
      <div className="flex items-center gap-1 px-1 pb-4">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setPosTab(key)}
            className={[
              'flex items-center gap-2 px-4 py-2 rounded-[var(--radius-md)] text-sm font-medium transition-colors',
              posTab === key
                ? 'bg-[var(--color-accent-amber)] text-black'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
            ].join(' ')}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0">
        {posTab === 'tables' && <POSTablesView />}
        {posTab === 'menu' && <POSMenuView />}
        {posTab === 'reports' && <POSReportsView />}
      </div>
    </div>
  )
}
