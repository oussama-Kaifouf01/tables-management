import { ShoppingCart, UtensilsCrossed, BarChart3 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAppStore } from '@/lib/store/useAppStore'
import { useUIStore } from '@/lib/store/useUIStore'
import { POSTablesView } from '@/components/pos/POSTablesView'
import { POSTerminal } from '@/components/pos/POSTerminal'
import { POSMenuView } from '@/components/pos/POSMenuView'
import { POSReportsView } from '@/components/pos/POSReportsView'

const TABS = [
  { key: 'tables' as const, label: 'Tables', icon: ShoppingCart },
  { key: 'menu' as const, label: 'Menu', icon: UtensilsCrossed },
  { key: 'reports' as const, label: 'Reports', icon: BarChart3 },
]

const POS_MODE_LABEL = {
  hybrid: 'Hybrid POS',
  integrated: 'Tables bound',
  standalone: 'Standalone',
}

export default function POSPage() {
  const featurePOS = useAppStore((s) => s.featurePOS)
  const posMode = useAppStore((s) => s.posMode)
  const posTab = useUIStore((s) => s.posTab)
  const setPosTab = useUIStore((s) => s.setPosTab)
  const isStandalone = posMode === 'standalone'
  const tabs = TABS.map((tab) =>
    tab.key === 'tables'
      ? { ...tab, label: isStandalone ? 'Terminal' : 'Tables' }
      : tab,
  )

  // POS module disabled → render only the menu manager (no tables / reports / tabs).
  // The menu API endpoints don't require POS, so users on Free or without
  // featurePOS can still curate the menu they expose via the customer page.
  if (!featurePOS) {
    return (
      <div className="flex h-[calc(100vh-6.5rem)] min-h-[520px] flex-col overflow-hidden">
        <PageHeader title="Menu" description="Manage categories and items" />
        <div className="min-h-0 flex-1 overflow-hidden">
          <POSMenuView />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100vh-6.5rem)] min-h-[520px] flex-col overflow-hidden">
      <PageHeader
        title="POS System"
        description={isStandalone ? 'Counter sales, menu, and reports' : 'Table orders, menu, and reports'}
        actions={
          <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary)]">
            {POS_MODE_LABEL[posMode]}
          </span>
        }
      />

      {/* Tab bar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto px-1 pb-4">
        {tabs.map(({ key, label, icon: Icon }) => (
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
      <div className="min-h-0 flex-1 overflow-hidden">
        {posTab === 'tables' && (
          isStandalone ? (
            <POSTerminal tableName="Counter Sale" serviceMode="counter" onBack={() => undefined} showBack={false} />
          ) : (
            <POSTablesView allowCounterSale={posMode === 'hybrid'} />
          )
        )}
        {posTab === 'menu' && <POSMenuView />}
        {posTab === 'reports' && <POSReportsView />}
      </div>
    </div>
  )
}
