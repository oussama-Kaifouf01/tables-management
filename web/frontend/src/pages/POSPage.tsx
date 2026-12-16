import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useCallback, useEffect, useRef } from 'react'
import { ShoppingCart, UtensilsCrossed, History, Maximize2, Minimize2, Printer, X, Download, LockKeyhole, WalletCards } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAppStore } from '@/lib/store/useAppStore'
import { useUIStore } from '@/lib/store/useUIStore'
import { POSTablesView } from '@/components/pos/POSTablesView'
import { POSTerminal } from '@/components/pos/POSTerminal'
import { POSSlotView } from '@/components/pos/POSSlotView'
import { POSMenuView } from '@/components/pos/POSMenuView'
import { POSReportsView } from '@/components/pos/POSReportsView'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { usePOSDaySession, usePOSMenuSync } from '@/lib/queries/usePOS'
import { usePOSPreferencesStore } from '@/lib/store/usePOSPreferencesStore'
import { useState } from 'react'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { PrinterSetupCard } from './SettingsPage'
import { toast } from 'sonner'
import { POSPrintQueueModal, POSPrintQueueWorker, useUnresolvedPrintJobCount } from '@/components/pos/POSPrintQueueModal'
import { POSRemoteCommandWorker } from '@/components/pos/POSRemoteCommandWorker'
import { hasPOSPermission } from '@/lib/pos/permissions'
import { POSExpenseCreateModal } from '@/components/pos/POSExpenseCreateModal'
import OrderReceiverPage from './OrderReceiverPage'
import { getNativeShell } from '@/lib/nativeShell'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isInstalledPwa() {
  return window.matchMedia('(display-mode: standalone)').matches
    || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
}

const TABS = [
  { key: 'tables' as const, get label() { return translateUi("Tables") }, icon: ShoppingCart },
  { key: 'menu' as const, label: 'Menu', icon: UtensilsCrossed },
  { key: 'reports' as const, get label() { return translateUi("History") }, icon: History },
]

const POS_MODE_LABEL = {
  hybrid: 'Hybrid POS',
  integrated: 'Tables bound',
  standalone: 'Standalone',
  slot_driven: 'Slot driven',
}

type POSPageProps = {
  shell?: 'portal' | 'standalone'
}

export default function POSPage({ shell = 'portal' }: POSPageProps) {
  useUiLanguage()
  const nativeShell = getNativeShell()

  usePOSMenuSync()
  const fullscreenRootRef = useRef<HTMLDivElement>(null)
  const featurePOS = useAppStore((s) => s.featurePOS)
  const posMode = useAppStore((s) => s.posMode)
  const posTab = useUIStore((s) => s.posTab)
  const selectedTerminalId = useUIStore((s) => s.posSelectedTableDocumentId)
  const setPosTab = useUIStore((s) => s.setPosTab)
  const posFullscreen = useUIStore((s) => s.posFullscreen)
  const setPosFullscreen = useUIStore((s) => s.setPosFullscreen)
  const inputMode = usePOSPreferencesStore((s) => s.inputMode)
  const [printerOpen, setPrinterOpen] = useState(false)
  const [printQueueOpen, setPrintQueueOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const unresolvedPrintJobs = useUnresolvedPrintJobCount()
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [appInstalled, setAppInstalled] = useState(() => isInstalledPwa())
  const restaurantQuery = useMyRestaurant()
  const daySessionQuery = usePOSDaySession(new Date().toISOString().slice(0, 10))
  const dayStatus = daySessionQuery.data?.data?.status
  const restaurant = restaurantQuery.data?.data?.[0]
  const isStandalone = posMode === 'standalone'
  const isSlotDriven = posMode === 'slot_driven'
  const terminalActive = posTab === 'tables' && (isStandalone || isSlotDriven || !!selectedTerminalId)
  const tabs = TABS.filter((tab) => tab.key !== 'menu' || hasPOSPermission('menu.manage')).filter((tab) => tab.key !== 'reports' || hasPOSPermission('history.view')).map((tab) =>
    tab.key === 'tables'
      ? { ...tab, label: isStandalone ? 'Terminal' : isSlotDriven ? 'Slots' : 'Tables' }
      : tab,
  )

  const enterFullscreen = useCallback(async () => {
    setPosFullscreen(true)
    try {
      await fullscreenRootRef.current?.requestFullscreen?.()
    } catch {
      // CSS fullscreen remains active when native fullscreen is unavailable.
    }
  }, [setPosFullscreen])

  const exitFullscreen = useCallback(async () => {
    setPosFullscreen(false)
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
    } catch {
      // The CSS fullscreen state is already cleared.
    }
  }, [setPosFullscreen])

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) setPosFullscreen(false)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [setPosFullscreen])

  useEffect(() => {
    if (!posFullscreen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPosFullscreen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [posFullscreen, setPosFullscreen])

  useEffect(() => () => setPosFullscreen(false), [setPosFullscreen])

  useEffect(() => {
    const terminalWindow = window as typeof window & { __ordevoInstallPrompt?: BeforeInstallPromptEvent }
    const handleInstallPrompt = () => setInstallPrompt(terminalWindow.__ordevoInstallPrompt ?? null)
    const handleInstalled = () => {
      setInstallPrompt(null)
      setAppInstalled(true)
    }
    const displayMode = window.matchMedia('(display-mode: standalone)')
    const handleDisplayMode = () => setAppInstalled(isInstalledPwa())

    handleInstallPrompt()
    window.addEventListener('ordevo:install-prompt-ready', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    displayMode.addEventListener('change', handleDisplayMode)
    return () => {
      window.removeEventListener('ordevo:install-prompt-ready', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
      displayMode.removeEventListener('change', handleDisplayMode)
    }
  }, [])

  const installApp = useCallback(async () => {
    if (!installPrompt) {
      toast.info(translateUi("In Chromium, open the menu (⋮) and choose “Install Ordevo POS” or “Install page as app”."))
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    delete (window as typeof window & { __ordevoInstallPrompt?: BeforeInstallPromptEvent }).__ordevoInstallPrompt
    setInstallPrompt(null)
    if (choice.outcome === 'accepted') setAppInstalled(true)
  }, [installPrompt])

  const fullscreenButton = posFullscreen ? (
    <Button
      variant="secondary"
      size="sm"
      onClick={exitFullscreen}
      aria-label={translateUi("Exit POS fullscreen")}
      title={translateUi("Exit fullscreen")}
    >
      <Minimize2 className="h-4 w-4" />
      {translateUi("Exit fullscreen")}</Button>
  ) : (
    <Button
      variant="secondary"
      size="sm"
      onClick={enterFullscreen}
      aria-label={translateUi("Enter POS fullscreen")}
      title={translateUi("Enter fullscreen")}
    >
      <Maximize2 className="h-4 w-4" />
      {translateUi("Fullscreen")}</Button>
  )

  const terminalHeaderActions = (
    <>
      {!nativeShell && !appInstalled && (
        <Button variant="secondary" size="sm" onClick={installApp} aria-label={translateUi("Install Ordevo POS on this device")}>
          <Download className="h-4 w-4" />
          {translateUi("Install")}</Button>
      )}
      {hasPOSPermission('history.view') && <Button variant="secondary" size="sm" onClick={() => setPosTab('reports')} aria-label={translateUi("Open today's order history")}>
        <History className="h-4 w-4" />
        {translateUi("History")}</Button>}
      {hasPOSPermission('expenses.create') && <Button variant="secondary" size="sm" onClick={() => setExpenseOpen(true)} aria-label={translateUi("Record an expense")}><WalletCards className="h-4 w-4"/>{translateUi("Expense")}</Button>}
      {hasPOSPermission('printer.configure') && <Button variant="secondary" size="sm" onClick={() => setPrinterOpen(true)} aria-label={translateUi("Configure receipt printer")}>
        <Printer className="h-4 w-4" />
        {translateUi("Printer")}</Button>}
      {hasPOSPermission('print_queue.manage') && <Button variant="secondary" size="sm" onClick={() => setPrintQueueOpen(true)} aria-label={translateUi("{{value0}} unresolved print jobs", { value0: unresolvedPrintJobs })}>
        <Printer className="h-4 w-4" />
        {translateUi("Queue")}{unresolvedPrintJobs > 0 ? ` (${unresolvedPrintJobs})` : ''}
      </Button>}
      {fullscreenButton}
    </>
  )

  // Keep all POS workspaces mounted. Besides preloading the whole route, this
  // preserves terminal state and prevents skeleton/empty flashes on tab changes.
  const renderTabContent = () => (
    <>
      <div className={posTab === 'tables' ? 'h-full' : 'hidden'} aria-hidden={posTab !== 'tables'}>
        {isStandalone ? (
          <POSTerminal
            tableName="Counter Sale"
            serviceMode="counter"
            onBack={() => undefined}
            showBack={false}
            headerActions={terminalHeaderActions}
          />
        ) : isSlotDriven ? (
          <POSSlotView headerActions={terminalHeaderActions} />
        ) : (
          <POSTablesView allowCounterSale={posMode === 'hybrid'} terminalHeaderActions={terminalHeaderActions} />
        )}
      </div>
      <div className={posTab === 'menu' ? 'h-full' : 'hidden'} aria-hidden={posTab !== 'menu'}>
        <POSMenuView />
      </div>
      <div className={posTab === 'reports' ? 'h-full' : 'hidden'} aria-hidden={posTab !== 'reports'}>
        <POSReportsView />
      </div>
    </>
  )

  // POS module disabled → render only the menu manager (no tables / reports / tabs).
  // The menu API endpoints don't require POS, so users on Free or without
  // featurePOS can still curate the menu they expose via the customer page.
  if (!featurePOS) {
    return (
      <div className="flex h-[calc(100dvh-8.75rem-env(safe-area-inset-bottom))] min-h-0 flex-col overflow-hidden md:h-[calc(100dvh-7rem)]">
        <PageHeader title="Menu" description={translateUi("Manage categories and items")} />
        <div className="min-h-0 flex-1 overflow-hidden">
          <POSMenuView />
        </div>
      </div>
    )
  }

  if (posMode === 'order_receiver') {
    return (
      <div ref={fullscreenRootRef} className="h-dvh bg-[var(--color-bg-base)]">
        <OrderReceiverPage />
      </div>
    )
  }

  return (
    <div
      ref={fullscreenRootRef}
      data-testid="pos-workspace"
      data-pos-fullscreen={posFullscreen ? 'true' : 'false'}
      data-pos-input-mode={inputMode}
      className={cn(
        'flex min-h-0 flex-col overflow-hidden bg-[var(--color-bg-base)]',
        posFullscreen
          ? 'fixed inset-0 z-[100] h-dvh min-h-0 p-0'
          : shell === 'standalone'
            ? 'h-dvh'
            : 'h-[calc(100dvh-8.75rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-7rem)]',
      )}
    >
      <POSPrintQueueWorker />
      <POSRemoteCommandWorker />
      {!posFullscreen && !terminalActive && (
        <PageHeader
          title={translateUi("POS System")}
          description={isStandalone ? translateUi("Counter sales, menu, and reports") : translateUi("Table orders, menu, and reports")}
          actions={
            <>
              <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                {POS_MODE_LABEL[posMode]}
              </span>
              {hasPOSPermission('expenses.create') && <Button variant="secondary" size="sm" onClick={() => setExpenseOpen(true)}><WalletCards className="h-4 w-4"/>{translateUi("Expense")}</Button>}
              {!isStandalone && fullscreenButton}
            </>
          }
        />
      )}

      {posFullscreen && !terminalActive && !isStandalone && (
        <div className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
              {isStandalone ? translateUi("Standalone POS") : translateUi("POS System")}
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              {isStandalone && posTab === 'tables' ? translateUi("Counter terminal") : POS_MODE_LABEL[posMode]}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!isStandalone && (
              <span className="hidden rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary)] sm:inline-flex">
                {POS_MODE_LABEL[posMode]}
              </span>
            )}
            {fullscreenButton}
          </div>
        </div>
      )}

      {/* Tab bar */}
      {!terminalActive && (
      <div
        className={cn(
          'flex shrink-0 items-center gap-1 overflow-x-auto px-1',
          posFullscreen
            ? 'border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-2'
            : 'pb-4',
        )}
      >
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            type="button"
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
      )}

      {/* Tab content */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {renderTabContent()}
        {posTab === 'tables' && !daySessionQuery.isLoading && dayStatus !== 'open' && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[var(--color-bg-base)]/95 p-6">
            <div className="max-w-md text-center"><LockKeyhole className="mx-auto h-12 w-12 text-[var(--color-accent-amber)]" /><h2 className="mt-4 text-xl font-bold text-[var(--color-text-primary)]">{translateUi("POS day")}{" "}{dayStatus === 'closed' ? translateUi("closed") : translateUi("not started")}</h2><p className="mt-2 text-sm text-[var(--color-text-secondary)]">{translateUi("New orders are blocked. Start a new business day to reset numbering, or reopen the closed day to continue its sequence.")}</p><Button className="mt-5" onClick={() => setPosTab('reports')}>{translateUi("Open day controls")}</Button></div>
          </div>
        )}
        {posTab === 'tables' && (!hasPOSPermission('orders.create') || !hasPOSPermission('orders.edit')) && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[var(--color-bg-base)]/95 p-6">
            <div className="max-w-md text-center"><LockKeyhole className="mx-auto h-12 w-12 text-[var(--color-accent-amber)]"/><h2 className="mt-4 text-xl font-bold">{translateUi("Order entry restricted")}</h2><p className="mt-2 text-sm text-[var(--color-text-secondary)]">{translateUi("This POS permission profile does not allow the current cashier to create and edit orders.")}</p></div>
          </div>
        )}
      </div>
      {printerOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label={translateUi("Receipt printer setup")}>
          <div className="max-h-[94dvh] w-full max-w-5xl overflow-y-auto rounded-[var(--radius-xl)] bg-[var(--color-bg-base)] p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div><h2 className="text-lg font-bold">{translateUi("Connect this POS printer")}</h2><p className="text-xs text-[var(--color-text-muted)]">{translateUi("Saved only on this enrolled terminal. No admin login is required.")}</p></div>
              <Button variant="secondary" size="sm" onClick={() => setPrinterOpen(false)} aria-label={translateUi("Close printer setup")}><X className="h-4 w-4" /></Button>
            </div>
            <PrinterSetupCard restaurant={restaurant ?? { name: 'Restaurant' }} />
          </div>
        </div>
      )}
      {printQueueOpen && <POSPrintQueueModal onClose={() => setPrintQueueOpen(false)} />}
      <POSExpenseCreateModal open={expenseOpen} onClose={() => setExpenseOpen(false)} />
    </div>
  )
}
