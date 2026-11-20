import { useState, useMemo } from 'react'
import { format } from 'date-fns'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { TrendingUp, Users, DollarSign, Receipt, AlertCircle, Lock, LockOpen, Printer, Ban, RotateCcw, Clock3, ChefHat, ChevronRight, Minus, Plus, Video } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { Button } from '@/components/ui/Button'
import {
  usePOSOrders,
  useEndOfDayReport,
  usePOSDaySession,
  useClosePOSDay,
  useReopenPOSDay,
  usePOSOrderTimeline,
  useRefundPOSPayment,
  useRemoveOrderItem,
  useUpdateOrderItemQty,
  useVoidOrder,
} from '@/lib/queries/usePOS'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import type { POSOrder, POSOrderStatus } from '@/lib/types/pos'
import { POSCheckoutModal } from './POSCheckoutModal'
import { printReceipt } from '@/lib/pos/receiptPrinter'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { restaurantFromResponse } from '@/lib/pos/currency'
import { toast } from 'sonner'

type ReportTab = 'history' | 'analytics'

const TODAY = format(new Date(), 'yyyy-MM-dd')

function orderTotal(order: POSOrder) {
  return (order.orderItems ?? [])
    .filter((i) => i.status !== 'voided')
    .reduce((s, i) => s + i.unitPrice * i.quantity, 0)
}

const STATUS_STYLE: Record<POSOrderStatus, { label: string; color: string }> = {
  open:           { label: 'Open',       color: 'bg-green-500/10 text-green-400' },
  sent:           { label: 'In Kitchen', color: 'bg-amber-500/10 text-amber-400' },
  partially_paid: { label: 'Part. Paid', color: 'bg-orange-500/10 text-orange-400' },
  paid:           { label: 'Paid',       color: 'bg-blue-500/10 text-blue-400' },
  voided:         { label: 'Voided',     color: 'bg-zinc-500/10 text-[var(--color-text-muted)]' },
  closed:         { label: 'Closed',     color: 'bg-zinc-500/10 text-[var(--color-text-muted)]' },
}

// ── History tab ───────────────────────────────────────────────────────────────

function HistoryTab() {
  const [date, setDate] = useState(TODAY)
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const isToday = date === TODAY
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkoutId, setCheckoutId] = useState<string | null>(null)

  const { data: ordersResp, isLoading } = usePOSOrders(date, { refetchInterval: isToday ? 30_000 : 0 })
  const { data: sessionResp } = usePOSDaySession(TODAY)
  const closeDay  = useClosePOSDay()
  const reopenDay = useReopenPOSDay()

  const orders: POSOrder[] = (ordersResp as any)?.data ?? []
  const session  = (sessionResp as any)?.data
  const isClosed = session?.status === 'closed'

  const sorted = useMemo(
    () => [...orders].sort((a, b) => (b.openedAt > a.openedAt ? 1 : -1)),
    [orders],
  )
  const selected = sorted.find((order) => order.documentId === selectedId) ?? sorted[0] ?? null

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-sm text-[var(--color-text-secondary)]">Orders</label>
          <input type="date" value={date} max={TODAY} onChange={(e) => setDate(e.target.value)} className="px-3 py-1.5 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-sm text-[var(--color-text-primary)]" />
          {!isToday && <Button variant="secondary" size="sm" onClick={() => setDate(TODAY)}>Today</Button>}
        </div>
        {isToday && <DayControl session={session} isClosed={isClosed} onClose={() => closeDay.mutate(TODAY)} onReopen={() => reopenDay.mutate(TODAY)} pending={closeDay.isPending || reopenDay.isPending} />}
      </div>

      {isLoading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} variant="rectangular" height={64} />)}</div> : sorted.length === 0 ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-[var(--color-text-muted)]"><AlertCircle className="h-4 w-4" />No orders for this date.</div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(300px,0.8fr)_minmax(420px,1.2fr)]">
          <div className="min-h-0 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
            {sorted.map((order) => <HistoryOrderRow key={order.documentId} order={order} selected={selected?.documentId === order.documentId} money={money} onClick={() => setSelectedId(order.documentId)} />)}
          </div>
          {selected && <OrderHistoryDetail order={selected} money={money} onPay={() => setCheckoutId(selected.documentId)} />}
        </div>
      )}
      {checkoutId && <POSCheckoutModal open onClose={() => setCheckoutId(null)} orderDocumentId={checkoutId} />}
    </div>
  )
}

function DayControl({ session, isClosed, onClose, onReopen, pending }: any) {
  return <div className={`flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 ${isClosed ? 'border-zinc-500/20' : 'border-green-500/20 bg-green-500/5'}`}>
    {isClosed ? <Lock className="h-3.5 w-3.5 text-zinc-400" /> : <LockOpen className="h-3.5 w-3.5 text-green-400" />}
    <span className={`text-xs font-medium ${isClosed ? 'text-zinc-400' : 'text-green-400'}`}>{isClosed ? `Day closed${session?.closedAt ? ` at ${format(new Date(session.closedAt), 'HH:mm')}` : ''}` : 'Day open'}</span>
    <Button variant="secondary" size="sm" onClick={isClosed ? onReopen : onClose} disabled={pending}>{isClosed ? 'Reopen' : 'End Day'}</Button>
  </div>
}

function paidAmount(order: POSOrder) {
  return (order.payments ?? []).filter((payment) => payment.status === 'completed').reduce((sum, payment) => sum + Number(payment.amount), 0)
}

function HistoryOrderRow({ order, selected, money, onClick }: { order: POSOrder; selected: boolean; money: (n: number) => string; onClick: () => void }) {
  const total = orderTotal(order)
  const paid = paidAmount(order)
  const unpaid = total > paid + 0.009 && order.status !== 'voided'
  return <button type="button" onClick={onClick} className={`flex w-full items-center gap-3 border-b border-[var(--color-border-subtle)] p-3 text-left last:border-0 ${selected ? 'bg-[var(--color-accent-amber-dim)]' : 'hover:bg-[var(--color-bg-elevated)]'}`}>
    <div className="w-12 shrink-0 text-sm font-bold tabular-nums text-[var(--color-text-primary)]">{format(new Date(order.openedAt), 'HH:mm')}</div>
    <div className="min-w-0 flex-1"><p className="truncate font-bold text-[var(--color-text-primary)]">{order.table?.name ?? (order.serviceMode === 'takeaway' ? 'Takeaway' : 'Counter sale')}</p><p className="text-xs text-[var(--color-text-muted)]">{order.orderItems?.filter((item) => item.status !== 'voided').length ?? 0} lines · {money(total)}</p></div>
    <div className="flex flex-col items-end gap-1">{unpaid ? <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">NOT PAID</span> : <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[order.status].color}`}>{STATUS_STYLE[order.status].label}</span>}<ChevronRight className="h-4 w-4 text-[var(--color-text-muted)]" /></div>
  </button>
}

const EVENT_LABELS: Record<string, string> = {
  ORDER_CREATED: 'Order created', ORDER_STATUS_CHANGED: 'Order status changed', SENT_TO_KITCHEN: 'Sent to kitchen',
  PAYMENT_PROCESSED: 'Payment received', PAYMENT_REFUNDED: 'Payment refunded', ORDER_VOIDED: 'Order cancelled',
  ITEM_ADDED: 'Item added', ITEM_MODIFIED: 'Item modified', ITEM_CANCELLED: 'Item cancelled',
}

function OrderHistoryDetail({ order, money, onPay }: { order: POSOrder; money: (n: number) => string; onPay: () => void }) {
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

  const reprint = async () => {
    try { await printReceipt({ order, restaurant, method: printerMethod, width: receiptWidth }); toast.success('Receipt reprinted') }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Reprint failed') }
  }

  return <div className="min-h-0 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3">
      <div className="mr-auto"><p className="font-bold text-[var(--color-text-primary)]">Order {order.documentId.slice(-8)}</p><p className="text-xs text-[var(--color-text-muted)]">Opened {format(new Date(order.openedAt), 'HH:mm:ss')} · {order.table?.name ?? 'Counter sale'}</p></div>
      {balance > 0 && order.status !== 'voided' && <Button size="sm" onClick={onPay}>Pay {money(balance)}</Button>}
      <Button variant="secondary" size="sm" onClick={reprint}><Printer className="h-4 w-4" /> Reprint</Button>
      {editable && <Button variant="secondary" size="sm" onClick={() => { if (window.confirm('Cancel this entire order?')) voidOrder.mutate(order.documentId) }}><Ban className="h-4 w-4" /> Cancel order</Button>}
    </div>

    <div className="grid gap-4 p-4 xl:grid-cols-2">
      <section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">Order details</h3>
        <div className="space-y-2">{activeItems.map((item) => <div key={item.documentId} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3">
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="font-bold text-[var(--color-text-primary)]">{item.quantity}× {item.menuItem?.name}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--color-text-muted)]"><ChefHat className="h-3.5 w-3.5" /> Kitchen: {item.status.replace('_', ' ')}</p></div><span className="font-bold tabular-nums text-[var(--color-text-primary)]">{money(item.unitPrice * item.quantity)}</span></div>
          {Array.isArray(item.modifiers) && item.modifiers.length > 0 && <div className="mt-2 border-l-2 border-[var(--color-accent-amber)] pl-2 text-xs text-[var(--color-text-secondary)]">{item.modifiers.map((option: any, index) => <div key={`${option.name}-${index}`}>{Math.max(1, Number(option.quantity) || 1)}× {option.name}</div>)}</div>}
          {editable && <div className="mt-2 flex items-center justify-end gap-1"><Button variant="secondary" size="sm" disabled={item.quantity <= 1} onClick={() => updateQty.mutate({ documentId: item.documentId, quantity: item.quantity - 1 })}><Minus className="h-3.5 w-3.5" /></Button><Button variant="secondary" size="sm" onClick={() => updateQty.mutate({ documentId: item.documentId, quantity: item.quantity + 1 })}><Plus className="h-3.5 w-3.5" /></Button><Button variant="secondary" size="sm" onClick={() => { if (window.confirm(`Cancel ${item.menuItem?.name}?`)) removeItem.mutate({ documentId: item.documentId, orderDocumentId: order.documentId }) }}><Ban className="h-3.5 w-3.5" /> Cancel item</Button></div>}
        </div>)}</div>
        <div className="mt-3 space-y-1 border-t border-[var(--color-border-subtle)] pt-3 text-sm"><div className="flex justify-between"><span>Total</span><strong>{money(total)}</strong></div><div className="flex justify-between"><span>Paid</span><strong>{money(paid)}</strong></div><div className={`flex justify-between font-bold ${balance > 0 ? 'text-red-400' : 'text-green-400'}`}><span>{balance > 0 ? 'Not paid' : 'Balance'}</span><span>{money(balance)}</span></div></div>
        {(order.payments ?? []).length > 0 && <div className="mt-4"><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">Payments</h3>{order.payments.map((payment) => <div key={payment.documentId} className="flex items-center gap-2 border-b border-[var(--color-border-subtle)] py-2 text-sm"><span className="flex-1 capitalize">{payment.tenderType.replace('_', ' ')}</span><span>{money(payment.amount)}</span><span className="text-xs uppercase text-[var(--color-text-muted)]">{payment.status}</span>{payment.status === 'completed' && <Button variant="secondary" size="sm" disabled={refund.isPending} onClick={() => { if (window.confirm(`Refund ${money(payment.amount)}?`)) refund.mutate({ paymentDocumentId: payment.documentId, orderDocumentId: order.documentId }) }}><RotateCcw className="h-3.5 w-3.5" /> Refund</Button>}</div>)}</div>}
      </section>
      <section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">Lifecycle timeline</h3>{order.documentId.startsWith('temp-') && <p className="mb-3 text-xs text-amber-400">Saved locally · detailed audit events will sync when online.</p>}{timelineError && <p className="mb-3 text-xs text-red-400">Detailed audit events could not be loaded. Showing timestamps stored on the order.</p>}{timelineLoading && !order.documentId.startsWith('temp-') && <p className="mb-3 text-xs text-[var(--color-text-muted)]">Loading detailed events…</p>}<div className="space-y-0">{timeline.map((event: any, index: number) => <div key={event.documentId ?? index} className="relative flex gap-3 pb-4"><div className="relative z-[1] mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-elevated)] text-[var(--color-accent-amber)]"><Clock3 className="h-3.5 w-3.5" /></div>{index < timeline.length - 1 && <div className="absolute left-[13px] top-7 h-full w-px bg-[var(--color-border-default)]" />}<div className="min-w-0 flex-1"><p className="font-bold text-[var(--color-text-primary)]">{EVENT_LABELS[event.action] ?? event.action?.replaceAll('_', ' ').toLowerCase()}</p><p className="text-xs tabular-nums text-[var(--color-text-muted)]">{format(new Date(event.occurredAt), 'HH:mm:ss')}</p>{event.afterState?.itemName && <p className="text-xs text-[var(--color-text-secondary)]">{event.afterState.itemName}</p>}{event.cameraReplayUrl ? <a href={event.cameraReplayUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--color-accent-amber)]"><Video className="h-3.5 w-3.5" /> Watch replay</a> : <span className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--color-text-muted)]"><Video className="h-3.5 w-3.5" /> Replay anchor ready</span>}</div></div>)}</div></section>
    </div>
  </div>
}

// ── Analytics tab ─────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon: Icon, color }: { label: string; value: string; icon: React.ElementType; color: string }) {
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
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const { data: eodResp, isLoading } = useEndOfDayReport(TODAY, true)
  const eod = (eodResp as any)?.data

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
        No sales data yet today.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <KpiCard label="Orders"        value={String(eod.totalOrders)}      icon={Receipt}    color="bg-blue-500/10 text-blue-400" />
        <KpiCard label="Covers"        value={String(eod.totalCovers)}      icon={Users}      color="bg-purple-500/10 text-purple-400" />
        <KpiCard label="Gross Revenue" value={money(eod.grossRevenue)}  icon={DollarSign} color="bg-green-500/10 text-green-400" />
        <KpiCard label="Tax Collected" value={money(eod.taxCollected)}  icon={TrendingUp} color="bg-amber-500/10 text-amber-400" />
        <KpiCard label="Tips"          value={money(eod.totalTips)}     icon={DollarSign} color="bg-teal-500/10 text-teal-400" />
        <KpiCard label="Net Revenue"   value={money(eod.netRevenue)}    icon={TrendingUp} color="bg-green-500/10 text-green-400" />
      </div>

      {eod.voidedOrders > 0 && (
        <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3 flex items-center justify-between text-sm">
          <span className="text-[var(--color-text-muted)]">Voided orders</span>
          <span className="font-medium text-[var(--color-text-primary)]">{eod.voidedOrders} ({money(eod.voidedValue)})</span>
        </div>
      )}

      {tenderChartData.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Revenue by Tender</CardTitle></CardHeader>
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

      {eod.topItems?.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Top Selling Items</CardTitle></CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border-subtle)]">
                  <th className="text-left px-4 py-2 text-[var(--color-text-muted)] font-medium">#</th>
                  <th className="text-left px-4 py-2 text-[var(--color-text-muted)] font-medium">Item</th>
                  <th className="text-right px-4 py-2 text-[var(--color-text-muted)] font-medium">Qty Sold</th>
                  <th className="text-right px-4 py-2 text-[var(--color-text-muted)] font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {eod.topItems.map((item: any, idx: number) => (
                  <tr key={item.menuItemId} className="border-b border-[var(--color-border-subtle)] last:border-0">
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
  const [tab, setTab] = useState<ReportTab>('history')

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        {(['history', 'analytics'] as ReportTab[]).map((t) => (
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
            {t === 'history' ? 'History' : 'Analytics'}
          </button>
        ))}
      </div>

      {tab === 'history' ? <HistoryTab /> : <AnalyticsTab />}
    </div>
  )
}
