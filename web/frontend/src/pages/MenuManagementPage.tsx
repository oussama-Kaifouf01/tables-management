import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { PageHeader } from '@/components/layout/PageHeader'
import { POSMenuView } from '@/components/pos/POSMenuView'
import { usePOSMenuSync } from '@/lib/queries/usePOS'

/** Restaurant menu editor, available independently from POS activation. */
export default function MenuManagementPage() {
  useUiLanguage()
  const menuSync = usePOSMenuSync()

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title={translateUi("Menu management")}
        description={translateUi("Create and update categories, items, prices, modifiers, images, and availability.")}
        actions={(
          <button
            type="button"
            onClick={() => void menuSync.refetch()}
            disabled={menuSync.isFetching}
            className="rounded-[var(--radius-md)] border border-[var(--color-border-default)] px-3 py-2 text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] disabled:opacity-50"
          >
            {menuSync.isFetching ? translateUi("Refreshing…") : translateUi("Refresh menu")}
          </button>
        )}
      />
      <div className="min-h-0 flex-1 overflow-hidden p-4">
        <POSMenuView />
      </div>
    </div>
  )
}
