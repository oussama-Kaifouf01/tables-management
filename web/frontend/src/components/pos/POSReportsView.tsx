import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useState, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { TrendingUp, DollarSign, Receipt, AlertCircle, Lock, LockOpen, Printer, Ban, RotateCcw, Clock3, ChefHat, ChevronLeft, ChevronRight, Minus, Plus, Video, WalletCards, PlusCircle, Trash2, Pencil, RefreshCw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { Button } from '@/components/ui/Button'
import {
  usePOSOrders,
  useEndOfDayReport,
  usePOSDaySession,
  usePOSDaySessions,
  useStartPOSDay,
  useClosePOSDay,
  useReopenPOSDay,
  usePOSOrderTimeline,
  useRefundPOSPayment,
  useRemoveOrderItem,
  useUpdateOrderItemQty,
  useVoidOrder,
  usePOSCashDrawer,
  useOpenPOSCashSession,
  usePOSExpenses,
  useUpdatePOSExpense,
  useDeletePOSExpense,
} from '@/lib/queries/usePOS'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import type { POSOrder, POSOrderStatus } from '@/lib/types/pos'
import { POSCheckoutModal } from './POSCheckoutModal'
import { printReceipt } from '@/lib/pos/receiptPrinter'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { restaurantFromResponse } from '@/lib/pos/currency'
import { toast } from 'sonner'
import { strapiPost } from '@/lib/strapi'
import { getLocalOrderReplay, getLocalRecorderConfig } from '@/lib/pos/localVideoRecorder'
import { syncService } from '@/lib/sync/SyncService'
import { queueManager } from '@/lib/sync/QueueManager'
import { usePOSDevices } from '@/lib/queries/usePOSDevices'
import { hasPOSPermission } from '@/lib/pos/permissions'

type ReportTab = 'history' | 'analytics'

const TODAY = format(new Date(), 'yyyy-MM-dd')

function localTerminalId() {
  try { return String(JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')?.documentId ?? '') }
  catch { return '' }
}

function orderTotal(order: POSOrder) {
  return (order.orderItems ?? [])
    .filter((i) => i.status !== 'voided')
    .reduce((s, i) => s + i.unitPrice * i.quantity, 0)
}

const STATUS_STYLE: Record<POSOrderStatus, { label: string; color: string }> = {
  open:           { get label() { return translateUi("Open") },       color: 'bg-green-500/10 text-green-400' },
  sent:           { get label() { return translateUi("In Kitchen") }, color: 'bg-amber-500/10 text-amber-400' },
  partially_paid: { get label() { return translateUi("Part. Paid") }, color: 'bg-orange-500/10 text-orange-400' },
  paid:           { get label() { return translateUi("Paid") },       color: 'bg-blue-500/10 text-blue-400' },
  voided:         { get label() { return translateUi("Voided") },     color: 'bg-zinc-500/10 text-[var(--color-text-muted)]' },
  closed:         { get label() { return translateUi("Closed") },     color: 'bg-zinc-500/10 text-[var(--color-text-muted)]' },
}

// ── History tab ───────────────────────────────────────────────────────────────

function HistoryTab() {
  useUiLanguage()

  const [terminalId, setTerminalId] = useState(() => localTerminalId())
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [confirmStart, setConfirmStart] = useState(false)
  const queryClient = useQueryClient()
  const enrolledTerminalId = localTerminalId()
  const devicesQuery = usePOSDevices(!enrolledTerminalId)
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkoutId, setCheckoutId] = useState<string | null>(null)

  const { data: ordersResp, isLoading } = usePOSOrders(undefined, { refetchInterval: 30_000 })
  const { data: sessionResp } = usePOSDaySession(TODAY)
  const { data: sessionsResp } = usePOSDaySessions()
  const startDay = useStartPOSDay()
  const closeDay  = useClosePOSDay()
  const reopenDay = useReopenPOSDay()

  const allOrders: POSOrder[] = (ordersResp as any)?.data ?? []
  const terminals = useMemo(() => {
    const byId = new Map<string, string>()
    for (const device of devicesQuery.data?.data ?? []) if (device.status === 'active') byId.set(device.documentId, device.deviceName)
    for (const order of allOrders) if (order.terminalId) byId.set(order.terminalId, order.terminalName || `POS ${order.terminalId.slice(-6)}`)
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [devicesQuery.data, allOrders])
  const session  = (sessionResp as any)?.data
  const sessions = ((sessionsResp as any)?.data ?? []) as any[]
  const effectiveSessionId = selectedSessionId || session?.documentId || ''
  const viewingCurrentSession = !selectedSessionId || selectedSessionId === session?.documentId
  const isClosed = session?.status === 'closed'
  const hasLegacyOrders = allOrders.some((order) => !order.daySessionId)
  const orders = effectiveSessionId === 'legacy' ? allOrders.filter((order) => !order.daySessionId) : effectiveSessionId ? allOrders.filter((order) => order.daySessionId === effectiveSessionId) : allOrders

  const sorted = useMemo(
    () => orders.filter((order) => !terminalId || order.terminalId === terminalId).sort((a, b) => (b.openedAt > a.openedAt ? 1 : -1)),
    [orders, terminalId],
  )
  const selected = sorted.find((order) => order.documentId === selectedId) ?? sorted[0] ?? null

  const forceSync = async () => {
    if (!navigator.onLine) {
      toast.error(translateUi("This POS is offline. Sync will resume when the internet returns."))
      return
    }
    setSyncing(true)
    try {
      const result = await syncService.processQueue(queryClient)
      await queryClient.refetchQueries({ queryKey: ['pos-orders-sync'], type: 'all' })
      const remaining = await queueManager.getQueueLength()
      if (remaining > 0) {
        toast.warning(translateUi("{{value0}} change{{value1}} still waiting to sync. The POS will keep retrying automatically.", { value0: remaining, value1: remaining === 1 ? '' : 's' }))
      } else if (result.succeeded > 0) {
        toast.success(translateUi("{{value0}} local change{{value1}} synced to the cloud.", { value0: result.succeeded, value1: result.succeeded === 1 ? '' : 's' }))
      } else {
        toast.success(translateUi("POS history is already synced with the cloud."))
      }
    } catch (error) {
      toast.error(error instanceof Error ? translateUi("Sync failed: {{value0}}", { value0: error.message }) : translateUi("Sync failed. The POS will retry automatically."))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-sm text-[var(--color-text-secondary)]">{translateUi("Business day")}</label>
          <select value={effectiveSessionId} onChange={(event) => setSelectedSessionId(event.target.value)} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1.5 text-sm text-[var(--color-text-primary)]">
            {sessions.length === 0 && <option value="">{translateUi("Not started")}</option>}
            {sessions.map((entry) => <option key={entry.documentId} value={entry.documentId}>{entry.openedAt ? format(new Date(entry.openedAt), 'dd MMM yyyy HH:mm') : entry.date} · {entry.status}</option>)}
            {hasLegacyOrders && <option value="legacy">{translateUi("Legacy / before business-day tracking")}</option>}
          </select>
          <select value={terminalId} onChange={(event) => setTerminalId(event.target.value)} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-1.5 text-sm text-[var(--color-text-primary)]">
            {!localTerminalId() && <option value="">{translateUi("All POS systems")}</option>}
            {terminals.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <Button variant="secondary" size="sm" onClick={() => void forceSync()} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? translateUi("Syncing…") : translateUi("Force sync")}
          </Button>
        </div>
        {viewingCurrentSession && hasPOSPermission('day.manage') && <DayControl session={session} isClosed={isClosed} onStart={() => setConfirmStart(true)} onClose={() => { if (window.confirm(translateUi("Close this business day? New orders will be blocked until a day is started or this day is reopened."))) closeDay.mutate(TODAY) }} onReopen={() => reopenDay.mutate(TODAY)} pending={startDay.isPending || closeDay.isPending || reopenDay.isPending} />}
      </div>

      {isLoading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={64} />)}</div> : sorted.length === 0 ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-[var(--color-text-muted)]"><AlertCircle className="h-4 w-4" />{translateUi("No orders for this date.")}</div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(300px,0.8fr)_minmax(420px,1.2fr)] lg:overflow-hidden">
          <div className="min-h-0 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
            {sorted.map((order) => <HistoryOrderRow key={order.documentId} order={order} selected={selected?.documentId === order.documentId} money={money} onClick={() => setSelectedId(order.documentId)} />)}
          </div>
          {selected && <OrderHistoryDetail order={selected} money={money} onPay={() => setCheckoutId(selected.documentId)} />}
        </div>
      )}
      {checkoutId && <POSCheckoutModal open onClose={() => setCheckoutId(null)} orderDocumentId={checkoutId} />}
      {confirmStart && <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-[var(--radius-xl)] bg-[var(--color-bg-surface)] p-6 shadow-2xl"><h2 className="text-lg font-bold text-[var(--color-text-primary)]">{translateUi("Start a new POS day?")}</h2><p className="mt-2 text-sm text-[var(--color-text-secondary)]">{translateUi("This creates a new business-day sales block and resets the order sequence to 1. Reopening the previous day instead will continue its last number.")}</p><div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirmStart(false)}>{translateUi("Cancel")}</Button><Button onClick={() => startDay.mutate(undefined, { onSuccess: () => setConfirmStart(false) })} disabled={startDay.isPending}>{startDay.isPending ? translateUi("Starting…") : translateUi("Confirm start day")}</Button></div></div></div>}
    </div>
  )
}

function DayControl({ session, isClosed, onStart, onClose, onReopen, pending }: any) {
  useUiLanguage()

  const notStarted = !session || session.status === 'not_started'
  return <div className={`flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 ${isClosed || notStarted ? 'border-zinc-500/20' : 'border-green-500/20 bg-green-500/5'}`}>
    {isClosed || notStarted ? <Lock className="h-3.5 w-3.5 text-zinc-400" /> : <LockOpen className="h-3.5 w-3.5 text-green-400" />}
    <span className={`text-xs font-medium ${isClosed || notStarted ? 'text-zinc-400' : 'text-green-400'}`}>{notStarted ? translateUi("Day not started") : isClosed ? translateUi("Day closed{{value0}}", { value0: session?.closedAt ? ` at ${format(new Date(session.closedAt), 'dd MMM HH:mm')}` : '' }) : translateUi("Day open{{value0}}", { value0: session?.openedAt ? ` since ${format(new Date(session.openedAt), 'dd MMM HH:mm')}` : '' })}</span>
    {isClosed && <Button variant="secondary" size="sm" onClick={onReopen} disabled={pending}>{translateUi("Reopen")}</Button>}
    {(isClosed || notStarted) && <Button size="sm" onClick={onStart} disabled={pending}>{translateUi("Start new day")}</Button>}
    {!isClosed && !notStarted && <Button variant="secondary" size="sm" onClick={onClose} disabled={pending}>{translateUi("Close day")}</Button>}
  </div>
}

function paidAmount(order: POSOrder) {
  return (order.payments ?? []).filter((payment) => payment.status === 'completed').reduce((sum, payment) => sum + Number(payment.amount), 0)
}

function HistoryOrderRow({ order, selected, money, onClick }: { order: POSOrder; selected: boolean; money: (n: number) => string; onClick: () => void }) {
  useUiLanguage()

  const total = orderTotal(order)
  const paid = paidAmount(order)
  const unpaid = total > paid + 0.009 && order.status !== 'voided'
  return <button type="button" onClick={onClick} className={`flex w-full items-center gap-3 border-b border-[var(--color-border-subtle)] p-3 text-left last:border-0 ${selected ? 'bg-[var(--color-accent-amber-dim)]' : 'hover:bg-[var(--color-bg-elevated)]'}`}>
    <div className="w-16 shrink-0"><p className="text-sm font-bold tabular-nums text-[var(--color-text-primary)]">{format(new Date(order.openedAt), 'HH:mm')}</p>{order.orderLabel && <p className="text-xs font-bold text-[var(--color-accent-amber)]">#{order.orderLabel}</p>}</div>
    <div className="min-w-0 flex-1"><p className="truncate font-bold text-[var(--color-text-primary)]">{order.table?.name ?? (order.serviceMode === 'takeaway' ? translateUi("Takeaway") : translateUi("Counter sale"))}</p><p className="text-xs text-[var(--color-text-muted)]">{order.orderItems?.filter((item) => item.status !== 'voided').length ?? 0} {" "}{translateUi("lines ·")}{" "}{money(total)} · {order.terminalName || translateUi("Legacy/unassigned POS")}</p></div>
    <div className="flex flex-col items-end gap-1">{unpaid ? <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">{translateUi("NOT PAID")}</span> : <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[order.status].color}`}>{STATUS_STYLE[order.status].label}</span>}<ChevronRight className="h-4 w-4 text-[var(--color-text-muted)]" /></div>
  </button>
}

const EVENT_LABELS: Record<string, string> = {
  ORDER_CREATED: 'Order created', ORDER_STATUS_CHANGED: 'Order status changed', SENT_TO_KITCHEN: 'Sent to kitchen',
  PAYMENT_PROCESSED: 'Payment received', PAYMENT_REFUNDED: 'Payment refunded', ORDER_VOIDED: 'Order cancelled',
  ITEM_ADDED: 'Item added', ITEM_MODIFIED: 'Item modified', ITEM_CANCELLED: 'Item cancelled',
}

export function OrderHistoryDetail({ order, money, onPay, onBack, highlightPartNumber, splitSlots }: { order: POSOrder; money: (n: number) => string; onPay: () => void; onBack?: () => void; highlightPartNumber?: number; splitSlots?: Array<{ partNumber: number; slotLabel?: string | null; quantity: number }> }) {
  useUiLanguage()

  const { data: timelineResp, isLoading: timelineLoading, isError: timelineError } = usePOSOrderTimeline(order.documentId)
  const auditTimeline = ((timelineResp as any)?.data ?? []) as any[]
  const timeline = useMemo(() => {
    const fallback: any[] = [{ documentId: `opened-${order.documentId}`, action: 'ORDER_CREATED', occurredAt: order.openedAt }]
    const sentTimes = (order.orderItems ?? []).map((item) => item.sentToKitchenAt).filter(Boolean) as string[]
    if (sentTimes.length) fallback.push({ documentId: `sent-${order.documentId}`, action: 'SENT_TO_KITCHEN', occurredAt: sentTimes.sort()[0] })
    for (const payment of order.payments ?? []) {
      fallback.push({
        documentId: `payment-${payment.documentId}`,
        action: payment.status === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_PROCESSED',
        occurredAt: payment.processedAt,
        afterState: { amount: payment.amount, tenderType: payment.tenderType },
      })
    }
    if (order.closedAt) fallback.push({
      documentId: `closed-${order.documentId}`,
      action: order.status === 'voided' ? 'ORDER_VOIDED' : 'ORDER_STATUS_CHANGED',
      occurredAt: order.closedAt,
      afterState: { status: order.status },
    })
    const combined = [...auditTimeline]
    for (const event of fallback) {
      const duplicate = combined.some((existing) => existing.action === event.action && Math.abs(new Date(existing.occurredAt).getTime() - new Date(event.occurredAt).getTime()) < 2_000)
      if (!duplicate) combined.push(event)
    }
    return combined.sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime())
  }, [auditTimeline, order])
  const refund = useRefundPOSPayment()
  const removeItem = useRemoveOrderItem()
  const updateQty = useUpdateOrderItemQty()
  const voidOrder = useVoidOrder()
  const { data: restaurantResp } = useMyRestaurant()
  const restaurant = restaurantFromResponse(restaurantResp)
  const printerMethod = usePOSPrinterStore((state) => state.method)
  const receiptWidth = usePOSPrinterStore((state) => state.receiptWidth)
  const activeItems = (order.orderItems ?? []).filter((item) => item.status !== 'voided')
  const total = orderTotal(order)
  const paid = paidAmount(order)
  const balance = Math.max(0, total - paid)
  const editable = !['paid', 'voided', 'closed'].includes(order.status)
  const [playback, setPlayback] = useState<{ url: string; label: string } | null>(null)
  const [playbackLoading, setPlaybackLoading] = useState<string | null>(null)

  const watchReplay = async (event: any) => {
    setPlaybackLoading(event.documentId)
    try {
      const timestamp = event.cameraTimestamp || event.occurredAt
      const recorder = getLocalRecorderConfig()
      let url = ''
      if (recorder.provider === 'disabled') {
        throw new Error(translateUi("Video replay is disabled on this POS device"))
      } else if (recorder.provider === 'local_rtsp') {
        const response = await getLocalOrderReplay(order.clientRequestId || order.documentId, timestamp)
        url = response?.url ?? ''
      } else {
        const response = await strapiPost<{ url: string }>('/api/pos/imou/playback', { timestamp, recordType: 'localRecord' })
        url = response.data?.url ?? ''
      }
      if (!url) throw new Error(translateUi("No recording was returned for this timestamp"))
      setPlayback({ url, label: `${EVENT_LABELS[event.action] ?? event.action} · ${format(new Date(event.occurredAt), 'HH:mm:ss')}` })
    } catch (error) { toast.error(error instanceof Error ? error.message : translateUi("Camera replay unavailable")) }
    finally { setPlaybackLoading(null) }
  }

  const reprint = async () => {
    try { await printReceipt({ order, restaurant, method: printerMethod, width: receiptWidth }); toast.success(translateUi("Receipt reprinted")) }
    catch (error) { toast.error(error instanceof Error ? error.message : translateUi("Reprint failed")) }
  }

  return <div className="min-h-0 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3">
      {onBack && <Button variant="secondary" size="sm" onClick={onBack}><ChevronLeft className="h-4 w-4" /> {" "}{translateUi("Slots")}</Button>}
      <div className="mr-auto"><p className="font-bold text-[var(--color-text-primary)]">{translateUi("Order")}{" "}{order.orderLabel ? `#${order.orderLabel}` : order.documentId.slice(-8)}</p><p className="text-xs text-[var(--color-text-muted)]">{translateUi("Opened")}{" "}{format(new Date(order.openedAt), 'HH:mm:ss')} · {order.table?.name ?? translateUi("Counter sale")}</p></div>
      {balance > 0 && order.status !== 'voided' && <Button size="sm" onClick={onPay}>{translateUi("Pay")}{" "}{money(balance)}</Button>}
      {hasPOSPermission('receipts.reprint') && <Button variant="secondary" size="sm" onClick={reprint}><Printer className="h-4 w-4" /> {" "}{translateUi("Reprint")}</Button>}
      {editable && hasPOSPermission('orders.void') && <Button variant="secondary" size="sm" onClick={() => { if (window.confirm(translateUi("Cancel this entire order?"))) voidOrder.mutate(order.documentId) }}><Ban className="h-4 w-4" /> {" "}{translateUi("Cancel order")}</Button>}
    </div>

    {splitSlots && splitSlots.length > 0 && <div className="mx-4 mt-4 rounded-[var(--radius-md)] border border-amber-400/40 bg-amber-400/10 p-3 text-sm"><b>{translateUi('One receipt · preparation split')}</b><div className="mt-1 space-y-1 text-xs text-[var(--color-text-secondary)]">{splitSlots.map((part) => <div key={part.partNumber} className={part.partNumber === highlightPartNumber ? 'font-bold text-amber-300' : ''}>{translateUi('Part')} {part.partNumber}: {part.quantity} {translateUi('items')} · {translateUi('ready in')} {part.slotLabel ?? '—'}</div>)}</div></div>}
    <div className="grid gap-4 p-4 xl:grid-cols-2">
      <section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Order details")}</h3>
        <div className="space-y-2">{activeItems.map((item: any) => <div key={item.documentId} className={`rounded-[var(--radius-md)] border p-3 ${item.__splitPartNumber === highlightPartNumber ? 'border-amber-400 bg-amber-400/10 ring-1 ring-amber-400/40' : 'border-[var(--color-border-subtle)] opacity-70'}`}>
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="font-bold text-[var(--color-text-primary)]">{item.quantity}× {item.menuItem?.name}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--color-text-muted)]"><ChefHat className="h-3.5 w-3.5" /> {" "}{translateUi("Kitchen:")}{" "}{translateUi(item.status.replaceAll('_', ' '))}</p></div><span className="font-bold tabular-nums text-[var(--color-text-primary)]">{money(item.unitPrice * item.quantity)}</span></div>
          {Array.isArray(item.modifiers) && item.modifiers.length > 0 && <div className="mt-2 border-l-2 border-[var(--color-accent-amber)] pl-2 text-xs text-[var(--color-text-secondary)]">{item.modifiers.map((option: any, index: number) => <div key={`${option.name}-${index}`}>{Math.max(1, Number(option.quantity) || 1)}× {option.name}</div>)}</div>}
          {editable && <div className="mt-2 flex items-center justify-end gap-1"><Button variant="secondary" size="sm" disabled={item.quantity <= 1} onClick={() => updateQty.mutate({ documentId: item.documentId, quantity: item.quantity - 1 })}><Minus className="h-3.5 w-3.5" /></Button><Button variant="secondary" size="sm" onClick={() => updateQty.mutate({ documentId: item.documentId, quantity: item.quantity + 1 })}><Plus className="h-3.5 w-3.5" /></Button><Button variant="secondary" size="sm" onClick={() => { if (window.confirm(translateUi("Cancel {{value0}}?", { value0: item.menuItem?.name }))) removeItem.mutate({ documentId: item.documentId, orderDocumentId: order.documentId }) }}><Ban className="h-3.5 w-3.5" /> {" "}{translateUi("Cancel item")}</Button></div>}
        </div>)}</div>
        <div className="mt-3 space-y-1 border-t border-[var(--color-border-subtle)] pt-3 text-sm"><div className="flex justify-between"><span>{translateUi("Total")}</span><strong>{money(total)}</strong></div><div className="flex justify-between"><span>{translateUi("Paid")}</span><strong>{money(paid)}</strong></div><div className={`flex justify-between font-bold ${balance > 0 ? 'text-red-400' : 'text-green-400'}`}><span>{balance > 0 ? translateUi("Not paid") : translateUi("Balance")}</span><span>{money(balance)}</span></div></div>
        {(order.payments ?? []).length > 0 && <div className="mt-4"><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Payments")}</h3>{order.payments.map((payment) => <div key={payment.documentId} className="flex items-center gap-2 border-b border-[var(--color-border-subtle)] py-2 text-sm"><span className="flex-1 capitalize">{translateUi(payment.tenderType.replaceAll('_', ' '))}</span><span>{money(payment.amount)}</span><span className="text-xs uppercase text-[var(--color-text-muted)]">{translateUi(payment.status)}</span>{payment.status === 'completed' && hasPOSPermission('payments.refund') && <Button variant="secondary" size="sm" disabled={refund.isPending} onClick={() => { if (window.confirm(translateUi("Refund {{value0}}?", { value0: money(payment.amount) }))) refund.mutate({ paymentDocumentId: payment.documentId, orderDocumentId: order.documentId }) }}><RotateCcw className="h-3.5 w-3.5" /> {" "}{translateUi("Refund")}</Button>}</div>)}</div>}
      </section>
      <section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Lifecycle timeline")}</h3>{order.documentId.startsWith('temp-') && <p className="mb-3 text-xs text-amber-400">{translateUi("Saved locally · detailed audit events will sync when online.")}</p>}{timelineError && <p className="mb-3 text-xs text-amber-400">{translateUi("Showing timestamps stored on the order; detailed audit records are temporarily unavailable.")}</p>}{timelineLoading && !order.documentId.startsWith('temp-') && <p className="mb-3 text-xs text-[var(--color-text-muted)]">{translateUi("Loading detailed events…")}</p>}{playback && <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-black p-2"><div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-bold text-white">{playback.label}</span><button className="text-xs text-white" onClick={() => setPlayback(null)}>{translateUi("Close")}</button></div><video src={playback.url} controls autoPlay className="max-h-72 w-full" /></div>}<div className="space-y-0">{timeline.map((event: any, index: number) => <div key={event.documentId ?? index} className="relative flex gap-3 pb-4"><div className="relative z-[1] mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-elevated)] text-[var(--color-accent-amber)]"><Clock3 className="h-3.5 w-3.5" /></div>{index < timeline.length - 1 && <div className="absolute left-[13px] top-7 h-full w-px bg-[var(--color-border-default)]" />}<div className="min-w-0 flex-1"><p className="font-bold text-[var(--color-text-primary)]">{EVENT_LABELS[event.action] ?? event.action?.replaceAll('_', ' ').toLowerCase()}</p><p className="text-xs tabular-nums text-[var(--color-text-muted)]">{format(new Date(event.occurredAt), 'HH:mm:ss')}</p>{event.afterState?.itemName && <p className="text-xs text-[var(--color-text-secondary)]">{event.afterState.itemName}</p>}<button disabled={playbackLoading === event.documentId} onClick={() => void watchReplay(event)} className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--color-accent-amber)] disabled:opacity-50"><Video className="h-3.5 w-3.5" /> {playbackLoading === event.documentId ? translateUi("Retrieving…") : translateUi("Watch replay")}</button></div></div>)}</div></section>
    </div>
  </div>
}

// ── Analytics tab ─────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon: Icon, color }: { label: string; value: string; icon: React.ElementType; color: string }) {
  useUiLanguage()

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-[var(--color-text-muted)] uppercase tracking-wide mb-1">{label}</p>
            <p className="text-xl font-semibold text-[var(--color-text-primary)]">{value}</p>
          </div>
          <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${color}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function AnalyticsTab() {
  useUiLanguage()

  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const [terminalId, setTerminalId] = useState(() => localTerminalId())
  const enrolledTerminalId = localTerminalId()
  const devicesQuery = usePOSDevices(!enrolledTerminalId)
  const { data: ordersResp } = usePOSOrders(TODAY)
  const reportOrders = ((ordersResp as any)?.data ?? []) as POSOrder[]
  const terminals = useMemo(() => {
    const byId = new Map<string, string>()
    for (const device of devicesQuery.data?.data ?? []) if (device.status === 'active') byId.set(device.documentId, device.deviceName)
    for (const order of reportOrders) if (order.terminalId) byId.set(order.terminalId, order.terminalName || `POS ${order.terminalId.slice(-6)}`)
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [devicesQuery.data, reportOrders])
  const { data: eodResp, isLoading } = useEndOfDayReport(TODAY, true, terminalId || undefined)
  const eod = (eodResp as any)?.data
  const { data: drawerResp } = usePOSCashDrawer(terminalId || undefined)
  const drawer = (drawerResp as any)?.data
  const canViewExpenses = hasPOSPermission('expenses.view')
  const canManageExpenses = hasPOSPermission('expenses.manage')
  const { data: expensesResp } = usePOSExpenses(TODAY, terminalId || undefined, canViewExpenses)
  const expenses = ((expensesResp as any)?.data ?? []) as any[]
  const openDrawer = useOpenPOSCashSession(terminalId || undefined)
  const updateExpense = useUpdatePOSExpense()
  const deleteExpense = useDeletePOSExpense()
  const [openingCash, setOpeningCash] = useState('')
  const [groupTopBy, setGroupTopBy] = useState<'item' | 'category'>('item')
  const [expenseDraft, setExpenseDraft] = useState({ documentId: '', description: '', category: '', amount: '', paidFrom: 'cash' as 'cash' | 'card' | 'other' })

  const tenderChartData = eod
    ? Object.entries(eod.byTenderType as Record<string, number>)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => ({ tender: k.replace('_', ' '), revenue: v }))
    : []

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={80} />)}
      </div>
    )
  }

  if (!eod) {
    return (
      <div className="flex items-center gap-2 text-sm text-[var(--color-text-muted)] py-12 justify-center">
        <AlertCircle className="h-4 w-4" />
        {translateUi("No sales data yet today.")}</div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium text-[var(--color-text-secondary)]">{translateUi("POS system")}</label>
        <select value={terminalId} onChange={(event) => setTerminalId(event.target.value)} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-primary)]">
          {!localTerminalId() && <option value="">{translateUi("All POS systems")}</option>}
          {terminals.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {hasPOSPermission('revenue.view') && <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <KpiCard label={translateUi("Orders")}        value={String(eod.totalOrders)}      icon={Receipt}    color="bg-blue-500/10 text-blue-400" />
        <KpiCard label={translateUi("Sales")} value={money(eod.grossRevenue)} icon={TrendingUp} color="bg-green-500/10 text-green-400" />
        <KpiCard label={translateUi("Cash in drawer")} value={money(drawer?.expectedCash ?? 0)} icon={DollarSign} color="bg-amber-500/10 text-amber-400" />
      </div>}

      {hasPOSPermission('drawer.manage') && <Card><CardHeader><CardTitle className="flex items-center gap-2"><WalletCards className="h-5 w-5" /> {" "}{translateUi("Cash drawer")}{drawer?.session?.terminalName ? ` · ${drawer.session.terminalName}` : ''}</CardTitle></CardHeader><CardContent>
        {!terminalId && !localTerminalId() ? <p className="text-sm text-[var(--color-text-muted)]">{translateUi("Select a POS system to inspect or open its individual cash drawer.")}</p> : !drawer?.session ? <div className="flex max-w-md gap-2"><input value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} inputMode="decimal" placeholder={translateUi("Starting cash")} className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 text-[var(--color-text-primary)]" /><Button disabled={!(Number(openingCash) >= 0)} onClick={() => openDrawer.mutate(Number(openingCash))}>{translateUi("Open drawer")}</Button></div> : <div className="grid gap-3 sm:grid-cols-4"><KpiCard label={translateUi("Starting cash")} value={money(drawer.openingCash)} icon={DollarSign} color="bg-zinc-500/10" /><KpiCard label={translateUi("Cash sales")} value={money(drawer.cashSales)} icon={DollarSign} color="bg-green-500/10 text-green-400" /><KpiCard label={translateUi("Cash expenses")} value={`−${money(drawer.cashExpenses)}`} icon={DollarSign} color="bg-red-500/10 text-red-400" /><KpiCard label={translateUi("Expected cash")} value={money(drawer.expectedCash)} icon={DollarSign} color="bg-amber-500/10 text-amber-400" /></div>}
        <p className="mt-3 text-xs text-[var(--color-text-muted)]">{translateUi("Card and wallet sales (")}{money(drawer?.cardSales ?? 0)}{translateUi(") are reported separately and never added to the physical drawer.")}</p>
      </CardContent></Card>}

      {(canViewExpenses || canManageExpenses) && <Card><CardHeader><CardTitle>{translateUi("Expenses")}</CardTitle></CardHeader><CardContent className="space-y-3">
        {!terminalId && !localTerminalId() && <p className="text-xs text-[var(--color-text-muted)]">{translateUi("Select a POS system before recording a drawer expense.")}</p>}
        {canManageExpenses && !!expenseDraft.documentId && <div className="grid gap-2 md:grid-cols-[1fr_160px_120px_120px_auto]"><input placeholder={translateUi("Description")} value={expenseDraft.description} onChange={(e) => setExpenseDraft((d) => ({ ...d, description: e.target.value }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input placeholder={translateUi("Category")} value={expenseDraft.category} onChange={(e) => setExpenseDraft((d) => ({ ...d, category: e.target.value }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><input placeholder={translateUi("Amount")} inputMode="decimal" value={expenseDraft.amount} onChange={(e) => setExpenseDraft((d) => ({ ...d, amount: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><select value={expenseDraft.paidFrom} onChange={(e) => setExpenseDraft((d) => ({ ...d, paidFrom: e.target.value as any }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-2"><option value="cash">{translateUi("Cash")}</option><option value="card">{translateUi("Card")}</option><option value="other">{translateUi("Other")}</option></select><Button disabled={(!terminalId && !localTerminalId()) || !expenseDraft.description.trim() || !/^\d+(?:\.\d{1,2})?$/.test(expenseDraft.amount) || !(Number(expenseDraft.amount) > 0)} onClick={() => { const payload = { description: expenseDraft.description, category: expenseDraft.category, amount: Number(expenseDraft.amount), paidFrom: expenseDraft.paidFrom, occurredAt: new Date().toISOString() }; updateExpense.mutate({ documentId: expenseDraft.documentId, ...payload }); setExpenseDraft({ documentId: '', description: '', category: '', amount: '', paidFrom: 'cash' }) }}><PlusCircle className="h-4 w-4" />{translateUi("Update")}</Button></div>}
        {canViewExpenses && expenses.map((expense) => <div key={expense.documentId} className="flex items-center gap-2 border-t border-[var(--color-border-subtle)] pt-2 text-sm"><span className="min-w-0 flex-1 font-medium">{expense.description}<span className="ml-2 block text-xs text-[var(--color-text-muted)]">{expense.category || translateUi("General")} · {expense.paidFrom} {" "}{translateUi("· created")}{" "}{format(new Date(expense.createdAt || expense.occurredAt), 'dd MMM yyyy HH:mm')}</span></span><strong>{money(Number(expense.amount))}</strong>{canManageExpenses && <><Button variant="secondary" size="sm" onClick={() => setExpenseDraft({ documentId: expense.documentId, description: expense.description, category: expense.category ?? '', amount: String(expense.amount), paidFrom: expense.paidFrom })}><Pencil className="h-3.5 w-3.5" /></Button><Button variant="secondary" size="sm" onClick={() => deleteExpense.mutate(expense.documentId)}><Trash2 className="h-3.5 w-3.5" /></Button></>}</div>)}
      </CardContent></Card>}

      {eod.voidedOrders > 0 && (
        <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3 flex items-center justify-between text-sm">
          <span className="text-[var(--color-text-muted)]">{translateUi("Voided orders")}</span>
          <span className="font-medium text-[var(--color-text-primary)]">{eod.voidedOrders} ({money(eod.voidedValue)})</span>
        </div>
      )}

      {tenderChartData.length > 0 && (
        <Card>
          <CardHeader><CardTitle>{translateUi("Revenue by Tender")}</CardTitle></CardHeader>
          <CardContent>
            <div className="h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tenderChartData}>
                  <XAxis dataKey="tender" tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--color-bg-elevated)', border: '1px solid var(--color-border-subtle)', borderRadius: 'var(--radius-md)', color: 'var(--color-text-primary)', fontSize: 12 }}
                    // @ts-expect-error Recharts may pass undefined values even when the series is numeric.
                    formatter={(v: number) => [money(v), 'Revenue']}
                  />
                  <Bar dataKey="revenue" fill="var(--color-accent-amber)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {(groupTopBy === 'item' ? eod.topItems : eod.topCategories)?.length > 0 && (
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>{translateUi("Top selling")}</CardTitle><div className="flex gap-1"><Button size="sm" variant={groupTopBy === 'item' ? 'primary' : 'secondary'} onClick={() => setGroupTopBy('item')}>{translateUi("Items")}</Button><Button size="sm" variant={groupTopBy === 'category' ? 'primary' : 'secondary'} onClick={() => setGroupTopBy('category')}>{translateUi("Categories")}</Button></div></div></CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border-subtle)]">
                  <th className="text-left px-4 py-2 text-[var(--color-text-muted)] font-medium">#</th>
                  <th className="text-left px-4 py-2 text-[var(--color-text-muted)] font-medium">{translateUi("Item")}</th>
                  <th className="text-right px-4 py-2 text-[var(--color-text-muted)] font-medium">{translateUi("Qty Sold")}</th>
                  <th className="text-right px-4 py-2 text-[var(--color-text-muted)] font-medium">{translateUi("Revenue")}</th>
                </tr>
              </thead>
              <tbody>
                {(groupTopBy === 'item' ? eod.topItems : eod.topCategories).map((item: any, idx: number) => (
                  <tr key={item.menuItemId ?? item.categoryId} className="border-b border-[var(--color-border-subtle)] last:border-0">
                    <td className="px-4 py-2 text-[var(--color-text-muted)] text-xs font-bold w-8">{idx + 1}</td>
                    <td className="px-4 py-2 text-[var(--color-text-primary)]">{item.name}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-text-secondary)]">{item.qty}</td>
                    <td className="px-4 py-2 text-right text-[var(--color-text-secondary)]">{money(item.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ── Root ──────────────────────────────────────────────────────────────────────

export function POSReportsView() {
  useUiLanguage()

  const [tab, setTab] = useState<ReportTab>('history')

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex shrink-0 items-center gap-1">
        {(['history', ...(hasPOSPermission('analytics.view') ? ['analytics'] : [])] as ReportTab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={[
              'px-3 py-1.5 rounded-[var(--radius-sm)] text-sm font-medium transition-colors',
              tab === t
                ? 'bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]',
            ].join(' ')}
          >
            {t === 'history' ? translateUi("History") : translateUi("Analytics")}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1">
        {tab === 'history' ? <HistoryTab /> : <div className="h-full overflow-y-auto pr-1"><AnalyticsTab /></div>}
      </div>
    </div>
  )
}
