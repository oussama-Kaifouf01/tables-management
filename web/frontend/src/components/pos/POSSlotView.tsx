import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CalendarClock, Clock3, LockKeyhole, Plus, ShoppingBag, Phone, Bell } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { useCreatePOSOrder, usePOSOrders, usePOSProductionBoard, useUpdateProductionAllocationStatus } from '@/lib/queries/usePOS'
import type { POSOrder } from '@/lib/types/pos'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import { POSTerminal } from './POSTerminal'
import { OrderHistoryDetail } from './POSReportsView'
import { POSCheckoutModal } from './POSCheckoutModal'
import { formatCapacity, slotOrderWeight, type SlotCapacitySettings } from '@/lib/pos/slotCapacity'
import { useReceiverMutation } from '@/lib/queries/useOrderReceiver'
import type { ReceiverOrder } from '@/lib/pos/receiver'

type SlotSettings = SlotCapacitySettings & {
  intervalMinutes?: number
  defaultCapacity?: number
  startTime?: string
  endTime?: string
  allowOverbooking?: boolean
  capacityOverrides?: Record<string, number>
  externalOrderHandling?: 'automatic' | 'manual'
}

type Slot = { key: string; startAt: string; endAt: string; label: string; capacity: number }

function ExternalOrderDetail({ allocation, money, onBack }: { allocation: any; money: (n: number) => string; onBack: () => void }) {
  const order = allocation.customerOrder ?? {}
  const items = order.preOrderItems ?? []
  return <div className="h-full min-h-0 overflow-y-auto p-4"><div className="rounded-[var(--radius-lg)] border border-sky-400/40 bg-[var(--color-bg-surface)]"><div className="flex items-center gap-3 border-b border-[var(--color-border-subtle)] p-4"><Button variant="secondary" size="sm" onClick={onBack}>← {translateUi("Slots")}</Button><div><h2 className="text-xl font-black">{translateUi("Order")} #{order.metadata?.posOrderNumber ?? '—'}</h2><p className="text-xs text-[var(--color-text-muted)]">{translateUi("Scheduled")} {order.date} · {order.time} · {order.source === 'she_answers' ? 'SheAnswers' : translateUi("External order")}</p></div></div><div className="grid gap-4 p-4 xl:grid-cols-2"><section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Order details")}</h3><div className="space-y-2">{items.map((item: any, index: number) => <div key={item.documentId ?? index} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3"><p className="font-bold">{item.quantity}× {item.menuItem?.name ?? 'Item'}{item.variant?.name ? ` · ${item.variant.name}` : ''}</p>{item.notes && <p className="mt-1 text-sm text-amber-300">{translateUi("Note")}: {item.notes}</p>}{Array.isArray(item.selectedOptions) && item.selectedOptions.length > 0 && <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{item.selectedOptions.map((option: any) => `${option.quantity ?? 1}× ${option.name ?? option.label ?? 'Extra'}`).join(' · ')}</p>}</div>)}</div><div className="mt-3 flex justify-between border-t border-[var(--color-border-subtle)] pt-3 text-sm"><span>{translateUi("Total")}</span><strong>{money(Number(order.subtotal ?? order.total ?? 0))}</strong></div></section><section><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Customer")}</h3><div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-3 text-sm"><p className="font-bold">{order.guest?.name ?? translateUi("Unknown customer")}</p>{order.guest?.phone && <p className="mt-1">{order.guest.phone}</p>}<p className="mt-2 text-[var(--color-text-secondary)]">{order.fulfillmentMethod === 'delivery' ? translateUi("Delivery") : translateUi("Pickup")}</p>{order.note && <p className="mt-2 text-amber-300">{translateUi("Order note")}: {order.note}</p>}{order.comment && <p className="mt-2 text-[var(--color-text-secondary)]">{order.comment}</p>}</div></section></div></div></div>
}

function localDate(value = new Date()) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

function createSlots(date: string, settings: SlotSettings): Slot[] {
  const minutes = Math.max(5, Number(settings.intervalMinutes) || 60)
  const [startHour, startMinute] = (settings.startTime ?? '09:00').split(':').map(Number)
  const [endHour, endMinute] = (settings.endTime ?? '23:00').split(':').map(Number)
  const start = new Date(`${date}T00:00:00`); start.setHours(startHour, startMinute, 0, 0)
  const end = new Date(`${date}T00:00:00`); end.setHours(endHour, endMinute, 0, 0)
  if (end <= start) end.setDate(end.getDate() + 1)
  const result: Slot[] = []
  for (let cursor = start.getTime(); cursor < end.getTime(); cursor += minutes * 60_000) {
    const slotStart = new Date(cursor)
    const slotEnd = new Date(Math.min(cursor + minutes * 60_000, end.getTime()))
    const hhmm = slotStart.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const key = `${date}|${String(slotStart.getHours()).padStart(2, '0')}:${String(slotStart.getMinutes()).padStart(2, '0')}`
    result.push({ key, startAt: slotStart.toISOString(), endAt: slotEnd.toISOString(), label: hhmm, capacity: Math.max(1, Number(settings.capacityOverrides?.[key] ?? settings.defaultCapacity) || 10) })
  }
  return result
}

export function POSSlotView({ headerActions }: { headerActions?: ReactNode }) {
  useUiLanguage()

  const [now, setNow] = useState(() => Date.now())
  const slotGridRef = useRef<HTMLDivElement>(null)
  const didAutoScroll = useRef(false)
  const date = localDate()
  const device = useMemo(() => { try { return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? '{}') } catch { return {} } }, [])
  const settings: SlotSettings = device.slotSettings ?? {}
  const slots = useMemo(() => createSlots(date, settings), [date, settings])
  const { data } = usePOSOrders(date, { refetchInterval: 15_000 })
  const { data: productionBoardData } = usePOSProductionBoard(date, { refetchInterval: 15_000 })
  const orders = ((data as any)?.data ?? []) as POSOrder[]
  const productionAllocations = ((productionBoardData as any)?.data ?? []) as Array<any>
  const [selectedKey, setSelectedKey] = useState(() => {
    const now = Date.now()
    return slots.find((slot) => new Date(slot.endAt).getTime() > now)?.key ?? slots[0]?.key ?? ''
  })
  const [selling, setSelling] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [selectedAllocationId, setSelectedAllocationId] = useState<string | null>(null)
  const [checkoutId, setCheckoutId] = useState<string | null>(null)
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const createOrder = useCreatePOSOrder()
  const updateAllocationStatus = useUpdateProductionAllocationStatus()
  const receiverMutation = useReceiverMutation()
  const [reviewAllocationId, setReviewAllocationId] = useState<string | null>(null)
  const autoAccepted = useRef(new Set<string>())
  const currentSlot = slots.find((slot) => new Date(slot.startAt).getTime() <= now && new Date(slot.endAt).getTime() > now)
  const selected = slots.find((slot) => slot.key === selectedKey) ?? slots[0]
  const ordersBySlot = useMemo(() => new Map(slots.map((slot) => [slot.key, orders.filter((order) => order.slotKey === slot.key && order.status !== 'voided' && ((order.orderItems ?? []).some((item) => item.status !== 'voided') || !order.splitGroupId))])), [orders, slots])
  const selectedOrders = selected ? ordersBySlot.get(selected.key) ?? [] : []
  const selectedAllocations = selected ? productionAllocations.filter((allocation) => allocation.slotKey === selected.key && allocation.status !== 'cancelled') : []
  const selectedAllocation = selectedAllocations.find((allocation) => allocation.documentId === selectedAllocationId) ?? null
  const reviewAllocation = productionAllocations.find((allocation) => allocation.documentId === reviewAllocationId) ?? null
  const selectedOrder = selectedOrders.find((order) => order.documentId === selectedOrderId) ?? null
  const splitMembers = useMemo(() => selectedOrder?.splitGroupId
    ? orders.filter((order) => order.splitGroupId === selectedOrder.splitGroupId).sort((a, b) => (a.splitPartNumber ?? 0) - (b.splitPartNumber ?? 0))
    : [], [orders, selectedOrder])
  const splitPaymentState = useMemo(() => {
    if (!selectedOrder?.splitGroupId || splitMembers.length < 2) return null
    const total = splitMembers.reduce((sum, member) => sum + (member.orderItems ?? []).filter((item) => item.status !== 'voided').reduce((itemSum, item) => itemSum + item.unitPrice * item.quantity, 0), 0)
    const paid = splitMembers.reduce((sum, member) => sum + (member.payments ?? []).filter((payment) => payment.status === 'completed').reduce((paymentSum, payment) => paymentSum + Number(payment.amount), 0), 0)
    return { total, paid, settled: paid + 0.009 >= total }
  }, [selectedOrder, splitMembers])
  const selectedReceiptOrder = useMemo(() => {
    if (!selectedOrder || splitMembers.length < 2) return selectedOrder
    return { ...selectedOrder, status: splitPaymentState?.settled ? 'paid' : selectedOrder.status, orderItems: splitMembers.flatMap((member) => (member.orderItems ?? []).map((item) => ({ ...item, __splitPartNumber: member.splitPartNumber }))), payments: splitMembers.flatMap((member) => member.payments ?? []) } as POSOrder
  }, [selectedOrder, splitMembers, splitPaymentState])
  const weightedCapacity = settings.capacityMode === 'weighted_items'
  const usedCapacity = weightedCapacity
    ? selectedOrders.reduce((sum, order) => sum + slotOrderWeight(order, settings), 0) + selectedAllocations.reduce((sum, allocation) => sum + Number(allocation.capacityUnits ?? 0), 0)
    : selectedOrders.length + selectedAllocations.length
  const remaining = selected ? Math.max(0, selected.capacity - usedCapacity) : 0
  const capacityLabel = weightedCapacity ? (settings.capacityUnitLabel?.trim() || 'units') : 'orders'
  const selectedIsPast = selected ? new Date(selected.endAt).getTime() <= now : false
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (didAutoScroll.current || !currentSlot || selling) return
    const target = slotGridRef.current?.querySelector<HTMLElement>(`[data-slot-key="${CSS.escape(currentSlot.key)}"]`)
    if (!target) return
    didAutoScroll.current = true
    window.requestAnimationFrame(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }, [currentSlot, selling])
  useEffect(() => {
    if (settings.externalOrderHandling === 'automatic') {
      for (const allocation of productionAllocations) {
        const order = allocation.customerOrder
        if (!order || order.status !== 'request' || autoAccepted.current.has(order.documentId)) continue
        autoAccepted.current.add(order.documentId)
        receiverMutation.mutate({ order: { ...order, receiverNumber: Number(order.metadata?.receiverNumber ?? 0) } as ReceiverOrder, status: 'approved', readyDate: order.date, readyTime: order.time })
      }
      return
    }
    if (settings.externalOrderHandling !== 'manual') return
    const pending = productionAllocations.find((allocation) => allocation.customerOrder?.status === 'request' && allocation.virtual !== true)
    if (pending && !reviewAllocationId) {
      setReviewAllocationId(pending.documentId)
      try { const context = new AudioContext(); const oscillator = context.createOscillator(); const gain = context.createGain(); oscillator.connect(gain); gain.connect(context.destination); oscillator.frequency.value = 880; gain.gain.value = 0.12; oscillator.start(); oscillator.stop(context.currentTime + 0.5) } catch { /* sound requires prior browser interaction */ }
    }
  }, [productionAllocations, reviewAllocationId, settings.externalOrderHandling, receiverMutation])
  const openNewOrder = async () => {
    if (!selected || selectedIsPast || (!remaining && !settings.allowOverbooking)) return
    const response: any = await createOrder.mutateAsync({ serviceMode: 'counter', slotKey: selected.key, slotStartAt: selected.startAt, slotEndAt: selected.endAt, slotLabel: selected.label })
    setSelectedOrderId(response?.data?.documentId ?? null)
    setSelling(true)
  }

  if (!selected) return <div className="grid h-full place-items-center text-sm text-[var(--color-text-muted)]">{translateUi("No slots are configured for today.")}</div>

  return <div className="flex h-full min-h-0 bg-[var(--color-bg-base)]">
    <aside className="flex w-[240px] shrink-0 flex-col border-r border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] lg:w-[310px]">
      <div className="border-b border-[var(--color-border-subtle)] p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">{translateUi("Selected slot")}</p>
        <div className="mt-2 flex items-end justify-between"><div><p className="text-3xl font-black">{selected.label}</p><p className="text-sm text-[var(--color-text-secondary)]">{date}</p></div><div className={cn('rounded-xl px-3 py-2 text-right', remaining ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400')}><b className="block text-xl">{formatCapacity(remaining)}/{formatCapacity(selected.capacity)}</b><span className="text-[10px] uppercase">{capacityLabel} {" "}{translateUi("left")}</span></div></div>
        <Button className="mt-4 w-full" loading={createOrder.isPending} disabled={selectedIsPast || (!remaining && !settings.allowOverbooking)} onClick={() => void openNewOrder()}>{selectedIsPast ? <LockKeyhole className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{selectedIsPast ? translateUi("Past slot · read only") : translateUi("New order in this slot")}</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3" onClick={(event) => { const text = (event.target as HTMLElement).closest('div')?.textContent ?? ''; if (!text.includes('SheAnswers') && !text.includes('External')) { setSelectedAllocationId(null); return; } const match = selectedAllocations.find((allocation) => text.includes(allocation.customerOrder?.guest?.name ?? '__no_customer__') || text.includes(String(allocation.customerOrder?.metadata?.posOrderNumber ?? '__no_number__'))); if (match) { setSelectedAllocationId(match.documentId); setSelectedOrderId(null); setSelling(false) } }}>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">{translateUi("Orders in this slot")}</p>
        {selectedOrders.length === 0 && selectedAllocations.length === 0 ? <div className="rounded-xl border border-dashed border-[var(--color-border-subtle)] p-6 text-center"><ShoppingBag className="mx-auto h-7 w-7 text-[var(--color-text-muted)]"/><p className="mt-2 text-sm text-[var(--color-text-muted)]">{translateUi("No orders yet")}</p></div> : <>{selectedOrders.map((order, index) => { const total = (order.orderItems ?? []).filter((item) => item.status !== 'voided').reduce((sum, item) => sum + item.unitPrice * item.quantity, 0); const paid = (order.payments ?? []).filter((payment) => payment.status === 'completed').reduce((sum, payment) => sum + Number(payment.amount), 0); const groupMembers = order.splitGroupId ? orders.filter((candidate) => candidate.splitGroupId === order.splitGroupId) : []; const groupTotal = groupMembers.reduce((sum, member) => sum + (member.orderItems ?? []).filter((item) => item.status !== 'voided').reduce((itemSum, item) => itemSum + item.unitPrice * item.quantity, 0), 0); const groupPaid = groupMembers.reduce((sum, member) => sum + (member.payments ?? []).filter((payment) => payment.status === 'completed').reduce((paymentSum, payment) => paymentSum + Number(payment.amount), 0), 0); const settledBySplitGroup = groupMembers.length > 1 && groupPaid + 0.009 >= groupTotal; const state = settledBySplitGroup || (order.status !== 'open' && paid + 0.009 >= total) ? 'Paid' : order.status === 'open' ? 'Open' : 'Not paid'; const partLabel = order.splitPartNumber && order.splitPartCount ? ` · ${translateUi('Part')} ${order.splitPartNumber}/${order.splitPartCount}` : ''; return <button type="button" key={order.documentId} onClick={() => { setSelectedAllocationId(null); setSelectedOrderId(order.documentId); setSelling(order.status === 'open' && !settledBySplitGroup) }} className={cn('mb-2 w-full rounded-xl border bg-[var(--color-bg-elevated)] p-3 text-left hover:border-amber-400', selectedOrderId === order.documentId ? 'border-amber-400' : 'border-[var(--color-border-subtle)]')}><div className="flex items-start justify-between gap-2"><div><b>{order.orderLabel ?? order.orderNumber ? `#${order.orderLabel ?? order.orderNumber}` : translateUi("Draft")}{partLabel}</b><p className="text-xs text-[var(--color-text-muted)]">{(order.orderItems ?? []).filter((item) => item.status !== 'voided').map((item) => `${item.quantity}× ${item.menuItem?.name ?? 'Item'}`).join(' · ') || translateUi("No items yet")}</p></div><span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase', state === 'Paid' ? 'bg-blue-500/15 text-blue-400' : state === 'Not paid' ? 'bg-red-500/15 text-red-400' : 'bg-green-500/15 text-green-400')}>{state}</span></div></button> })}{selectedAllocations.map((allocation) => { const order = allocation.customerOrder; const items = (allocation.allocatedItems ?? []).map((item: any) => `${item.quantity}× ${item.menuItemName ?? item.menuItemDocumentId}`).join(' · '); const nextStatus = allocation.status === 'planned' ? 'preparing' : allocation.status === 'preparing' ? 'prepared' : allocation.status === 'prepared' ? 'ready' : null; return <div key={allocation.documentId} className="mb-2 rounded-xl border border-sky-400/40 bg-sky-400/10 p-3"><div className="flex items-start justify-between gap-2"><div><b>#{order?.metadata?.posOrderNumber ?? order?.customerNumber ?? order?.documentId?.slice(-6) ?? 'External'}</b><p className="text-xs font-semibold text-sky-300">{order?.source === 'she_answers' ? 'SheAnswers' : 'External'} · {order?.guest?.name ?? translateUi("Customer order")}</p><p className="text-xs text-[var(--color-text-muted)]">{items || translateUi("Production allocation")}</p></div><button type="button" disabled={allocation.virtual === true || !nextStatus || updateAllocationStatus.isPending} onClick={() => nextStatus && allocation.virtual !== true && updateAllocationStatus.mutate({ documentId: allocation.documentId, status: nextStatus })} className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-sky-300">{allocation.virtual === true ? translateUi("Scheduled") : allocation.status}</button></div></div> })}</>}
      </div>
    </aside>
    <main className="relative min-w-0 flex-1">{selectedAllocation && <div className="absolute inset-0 z-20 bg-[var(--color-bg-base)]"><ExternalOrderDetail allocation={selectedAllocation} money={money} onBack={() => setSelectedAllocationId(null)} /></div>}
      {selling ? <POSTerminal tableName={`${selected.label} slot`} serviceMode="counter" showBack onBack={() => { setSelling(false); setSelectedOrderId(null) }} headerActions={headerActions} slot={selected} orderDocumentId={selectedOrderId} /> : selectedReceiptOrder && selectedReceiptOrder.status !== 'open' ? <div className="h-full min-h-0 p-4"><OrderHistoryDetail order={selectedReceiptOrder} money={money} onPay={() => setCheckoutId(selectedReceiptOrder.documentId)} onBack={() => setSelectedOrderId(null)} highlightPartNumber={selectedOrder?.splitPartNumber ?? undefined} splitSlots={splitMembers.map((member) => ({ partNumber: member.splitPartNumber ?? 0, slotLabel: member.slotLabel, quantity: (member.orderItems ?? []).reduce((sum, item) => sum + item.quantity, 0) }))} /></div> : <div className="flex h-full min-h-0 flex-col">
        <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] p-3"><div className="min-w-0"><h2 className="flex items-center gap-2 text-lg font-black"><CalendarClock className="h-5 w-5 shrink-0 text-amber-400"/> {" "}{translateUi("Today’s order slots")}</h2><p className="text-xs text-[var(--color-text-muted)]">{translateUi("Pick a time, then open an order. Capacity updates instantly.")}</p></div><div className="pos-terminal-actions flex shrink-0 gap-2">{headerActions}</div></div>
        <div ref={slotGridRef} className="grid min-h-0 flex-1 auto-rows-[120px] grid-cols-2 gap-3 overflow-y-auto p-4 lg:grid-cols-3 xl:grid-cols-4">{slots.map((slot) => { const slotOrders = ordersBySlot.get(slot.key) ?? []; const slotAllocations = productionAllocations.filter((allocation) => allocation.slotKey === slot.key && allocation.status !== 'cancelled'); const used = weightedCapacity ? slotOrders.reduce((sum, order) => sum + slotOrderWeight(order, settings), 0) + slotAllocations.reduce((sum, allocation) => sum + Number(allocation.capacityUnits ?? 0), 0) : slotOrders.length + slotAllocations.length; const left = Math.max(0, slot.capacity - used); const active = slot.key === selected.key; const past = new Date(slot.endAt).getTime() <= now; const isCurrent = slot.key === currentSlot?.key; return <button type="button" key={slot.key} data-slot-key={slot.key} onClick={() => { setSelectedKey(slot.key); setSelectedOrderId(null); setSelling(false) }} className={cn('relative rounded-2xl border p-4 text-left transition-all', active ? 'border-amber-400 bg-amber-400/10 ring-2 ring-amber-400/20' : 'border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] hover:-translate-y-0.5 hover:border-amber-400/60', left === 0 && 'opacity-70', past && 'opacity-60')}>
          {isCurrent && <><span className="absolute -left-1 bottom-[-6px] top-[-6px] w-1 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.9)]"/><span className="absolute -top-2 left-3 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-black text-white">{translateUi("NOW")}</span></>}
          <div className="flex items-start justify-between"><span className="flex items-center gap-1 text-base font-black">{past ? <LockKeyhole className="h-4 w-4 text-red-400"/> : <Clock3 className="h-4 w-4"/>}{slot.label}</span><span className={cn('rounded-full px-2 py-1 text-[10px] font-black', past ? 'bg-red-500/15 text-red-400' : left ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400')}>{past ? translateUi("Locked") : `${formatCapacity(left)}/${formatCapacity(slot.capacity)} ${weightedCapacity ? capacityLabel : translateUi("left")}`}</span></div><div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-black/20"><div className={cn('h-full rounded-full', left ? 'bg-amber-400' : 'bg-red-500')} style={{ width: `${Math.min(100, (used / slot.capacity) * 100)}%` }}/></div></button> })}</div>
      </div>}
    </main>
    {checkoutId && <POSCheckoutModal open onClose={() => setCheckoutId(null)} orderDocumentId={checkoutId} />}
    {reviewAllocation?.customerOrder && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"><div className="w-full max-w-xl rounded-2xl border border-amber-400/50 bg-[var(--color-bg-surface)] p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-amber-400"><Bell className="mr-1 inline h-4 w-4" />{translateUi("New SheAnswers order")}</p><h2 className="mt-1 text-2xl font-black">{reviewAllocation.customerOrder.guest?.name ?? translateUi("Customer")}</h2><p className="mt-1 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]"><Phone className="h-4 w-4" />{reviewAllocation.customerOrder.guest?.phone ?? translateUi("Phone unavailable")}</p></div><button type="button" className="text-2xl text-[var(--color-text-muted)]" onClick={() => setReviewAllocationId(null)} aria-label={translateUi("Close")}>×</button></div><div className="mt-4 grid gap-2 rounded-xl bg-[var(--color-bg-elevated)] p-3 text-sm"><p><b>{translateUi("Slot")}:</b> {reviewAllocation.customerOrder.date} · {reviewAllocation.customerOrder.time}</p><p><b>{translateUi("Order")}:</b> {(reviewAllocation.customerOrder.preOrderItems ?? []).map((item: any) => `${item.quantity}× ${item.menuItem?.name ?? translateUi("Item")}`).join(' · ')}</p><p className="text-lg font-bold"><b>{translateUi("Total")}:</b> {money(Number(reviewAllocation.customerOrder.total ?? reviewAllocation.customerOrder.subtotal ?? 0))}</p></div><div className="mt-5 flex gap-3"><Button className="flex-1" loading={receiverMutation.isPending} onClick={() => { const order = { ...reviewAllocation.customerOrder, receiverNumber: Number(reviewAllocation.customerOrder.metadata?.receiverNumber ?? 0) } as ReceiverOrder; receiverMutation.mutate({ order, status: 'approved', readyDate: order.date, readyTime: order.time }, { onSuccess: () => setReviewAllocationId(null) }) }}>{translateUi("Accept order")}</Button><Button variant="danger" disabled={receiverMutation.isPending} onClick={() => { const order = { ...reviewAllocation.customerOrder, receiverNumber: Number(reviewAllocation.customerOrder.metadata?.receiverNumber ?? 0) } as ReceiverOrder; receiverMutation.mutate({ order, status: 'canceled' }, { onSuccess: () => setReviewAllocationId(null) }) }}>{translateUi("Decline")}</Button></div></div></div>}
  </div>
}
