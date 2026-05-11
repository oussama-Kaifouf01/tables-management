import { ShoppingCart, UtensilsCrossed, BarChart3 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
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

  // POS module disabled → render only the menu manager (no tables / reports / tabs).
  // The menu API endpoints don't require POS, so users on Free or without
  // featurePOS can still curate the menu they expose via the customer page.
  if (!featurePOS) {
    return (
      <div className="flex flex-col h-full">
        <PageHeader title="Menu" description="Manage categories and items" />
        <div className="flex-1 min-h-0">
          <POSMenuView />
        </div>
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
