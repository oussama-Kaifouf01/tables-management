import { useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import { Bell, BellOff, Clock, Maximize2, Printer, RefreshCw, Search, Settings2, ShoppingBag, Truck } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { DatePicker } from '@/components/ui/DatePicker'
import { Modal } from '@/components/ui/Modal'
import { ReceiverOrderDetail } from '@/components/pos/receiver/ReceiverOrderDetail'
import { ReceiverSettings } from '@/components/pos/receiver/ReceiverSettings'
import { Confirmation } from '@/components/pos/receiver/ReceiverControls'
import { useReceiverOrders, useReceiverCommand, useReceiverPrint, useReceiverPrintJobs, useReceiverLocalPrintAction, receiverDeviceId } from '@/lib/queries/useOrderReceiver'
import { receiverDefaults, useReceiverStore, type ReceiverFilter } from '@/lib/store/useReceiverStore'
import { useAppStore } from '@/lib/store/useAppStore'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { formatMoney, futureOrder, readyAt, scheduled, type ReceiverOrder } from '@/lib/pos/receiver'
import { useReceiverAlerts } from '@/lib/hooks/useReceiverAlerts'
import { translateUi as t, useUiLanguage } from '@/lib/uiTranslation'
import '@/lib/receiverTranslations'
import i18n, { applyRTL } from '@/lib/i18n'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { checkNetworkPrinter } from '@/lib/pos/networkPrinterStatus'

const lanes = [
  { status: 'request', label: 'New orders', color: 'var(--color-accent-blue)' },
  { status: 'approved', label: 'Preparing', color: 'var(--color-accent-amber)' },
  { status: 'arrived', label: 'Ready', color: 'var(--color-accent-green)' },
  { status: 'in_delivery', label: 'Out for delivery', color: '#8b5cf6' },
  { status: 'left', label: 'Completed', color: 'var(--color-text-muted)' },
  { status: 'no_show', label: 'No-show', color: 'var(--color-accent-red)' },
  { status: 'canceled', label: 'Canceled', color: 'var(--color-text-muted)' },
] as const

function ReceiverCard({ order, currency, now, compact, onOpen }: { order: ReceiverOrder; currency: string; now: number; compact: boolean; onOpen: () => void }) {
  const minutes = Math.ceil((readyAt(order).getTime() - now) / 60000)
  return <button type="button" onClick={onOpen} aria-label={`${t('Order #')}${order.receiverNumber}`} className={`w-full rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] text-left shadow-sm transition hover:border-[var(--color-accent-amber)] ${compact ? 'min-h-14 p-3' : 'p-4'}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-lg font-black tabular-nums">#{order.receiverNumber}</span><span className="font-semibold tabular-nums">{formatMoney(order.total ?? order.subtotal, currency)}</span></div>
    {!compact && <><div className="mt-3 flex items-start justify-between gap-2"><span className="text-lg font-semibold">{order.guest?.name ?? t('Customer')}</span>{order.fulfillmentMethod === 'delivery' ? <Truck size={20} /> : <ShoppingBag size={20} />}</div>
      <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t(order.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Collection')} · {t(scheduled(order) ? 'Scheduled' : 'ASAP')}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-[var(--color-border-subtle)] py-3"><span className="inline-flex items-center gap-2 text-lg font-bold"><Clock size={18} />{order.time}</span><span className={`text-sm font-semibold ${minutes < 0 ? 'text-[var(--color-accent-red)]' : 'text-[var(--color-text-secondary)]'}`}>{minutes < 0 ? t('{{minutes}} min late', { minutes: Math.abs(minutes) }) : t('In {{minutes}} min', { minutes })}</span></div>
      <p className="mt-3 line-clamp-3 text-sm leading-6">{(order.preOrderItems ?? []).map(i => `${i.quantity} × ${i.menuItem?.name ?? t('Item')}`).join(' · ')}</p>
      {(order.comment || order.note) && <p className="mt-2 line-clamp-2 rounded-md bg-[var(--color-accent-amber-dim)] p-2 text-sm">{order.comment || order.note}</p>}
      <div className="mt-3 flex justify-between gap-2 text-xs text-[var(--color-text-muted)]"><span>{order.date}</span><span>{t(order.paymentStatus === 'paid' ? 'Paid' : 'Not paid')}</span></div>
      {order.status === 'request' && <span className="mt-3 flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber)] font-semibold text-[#1a1714]">{t('Review and accept')}</span>}
    </>}
  </button>
}

export default function OrderReceiverPage() {
  useUiLanguage()
  const restaurantId = useAppStore(s => s.restaurantId)
  const key = `${restaurantId}:${receiverDeviceId() || 'portal'}`
  const preferences = useReceiverStore(s => s.byDevice[key]) ?? receiverDefaults
  const printerMethod = usePOSPrinterStore(s => s.method)
  const printerHost = usePOSPrinterStore(s => s.networkHost)
  const printerPort = usePOSPrinterStore(s => s.networkPort)
  const language = useAppStore(s => s.languageCode)
  useEffect(() => { if (preferences.language && preferences.language !== language) { useAppStore.getState().setLanguageCode(preferences.language); void i18n.changeLanguage(preferences.language); applyRTL(preferences.language) } }, [preferences.language, language])
  const setPreferences = (patch: Partial<typeof preferences>) => useReceiverStore.getState().set(key, patch)
  const restaurant = useMyRestaurant().data?.data?.[0]
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [filter, setFilter] = useState<ReceiverFilter>(preferences.openingQueue)
  const [search, setSearch] = useState('')
  const [fulfillment, setFulfillment] = useState('all')
  const [now, setNow] = useState(Date.now())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const [endDay, setEndDay] = useState(false)
  const [duplicate, setDuplicate] = useState<{ order: ReceiverOrder; kind: 'kitchen' | 'customer' } | null>(null)
  const [extraOrder, setExtraOrder] = useState<ReceiverOrder | null>(null)
  const [retryJob, setRetryJob] = useState<string | null>(null)
  const [networkPrinterOnline, setNetworkPrinterOnline] = useState<boolean | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const query = useReceiverOrders(date, preferences.pollSeconds)
  const command = useReceiverCommand()
  const print = useReceiverPrint()
  const printAction = useReceiverLocalPrintAction()
  const device = query.data?.device
  const jobs = useReceiverPrintJobs(device?.documentId)
  const orders = query.data?.orders ?? []
  const lead = Number((restaurant as any)?.bookingPageConfig?.scheduledOrderLeadMinutes ?? 30)
  const alerts = useReceiverAlerts(orders, preferences, now, lead)
  const selected = orders.find(o => o.documentId === selectedId)
  useEffect(() => {
    if (printerMethod !== 'network') { setNetworkPrinterOnline(null); return }
    let stopped = false
    const check = async () => { const online = await checkNetworkPrinter(printerHost, printerPort); if (!stopped) setNetworkPrinterOnline(online) }
    void check()
    const timer = window.setInterval(() => void check(), 30_000)
    return () => { stopped = true; window.clearInterval(timer) }
  }, [printerHost, printerMethod, printerPort])
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const visible = orders.filter(o => {
    const term = search.trim().toLowerCase()
    if (term && !`${o.receiverNumber} ${o.guest?.name ?? ''} ${o.guest?.phone ?? ''}`.toLowerCase().includes(term)) return false
    if (fulfillment !== 'all' && o.fulfillmentMethod !== fulfillment) return false
    if (filter === 'scheduled') return futureOrder(o, now, lead)
    if (filter === 'now') return !futureOrder(o, now, lead) && (o.date === date || ['request', 'approved', 'arrived', 'in_delivery'].includes(o.status))
    return o.date === date
  }).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
  const printOrder = async (order: ReceiverOrder, kind: 'kitchen' | 'customer', duplicate = false, copy = 0) => {
    if (device) await print.mutateAsync({ order, kind, settings: preferences, restaurant, deviceId: device.documentId, duplicate, copy })
  }
  const extraCopies = async (order: ReceiverOrder) => { for (let copy = 1; copy <= preferences.extraCopies; copy++) await printOrder(order, 'customer', false, copy) }
  const accepted = async (order: ReceiverOrder) => {
    if (!preferences.autoPrint) return
    if (preferences.kitchen) await printOrder(order, 'kitchen').catch(() => undefined)
    if (preferences.customer) await printOrder(order, 'customer').catch(() => undefined)
    if (preferences.extraCopies) {
      if (preferences.automaticCopies) await extraCopies(order).catch(() => undefined)
      else setExtraOrder(order)
    }
  }
  const pendingPrints = jobs.local.filter(j => j.status !== 'confirmed').length + (jobs.cloud.data ?? []).filter(j => j.status !== 'success').length
  return <div ref={root} className="flex h-dvh min-h-0 flex-col bg-[var(--color-bg-base)] text-[var(--color-text-primary)]">
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-4 py-3"><div className="mr-auto"><h1 className="text-xl font-bold">{t('Order receiver')}</h1><p className="text-sm text-[var(--color-text-muted)]">{restaurant?.name} · {device?.deviceName}</p></div>
      {printerMethod === 'network' && <button type="button" onClick={() => setSettingsOpen(true)} title={t(networkPrinterOnline ? 'Network printer connected' : 'Network printer disconnected')} aria-label={t(networkPrinterOnline ? 'Network printer connected' : 'Network printer disconnected')} className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border ${networkPrinterOnline ? 'border-[var(--color-accent-green)] bg-[var(--color-accent-green-dim)] text-[var(--color-accent-green)]' : 'border-[var(--color-accent-red)] bg-[var(--color-accent-red-dim)] text-[var(--color-accent-red)]'}`}><Printer size={20} /></button>}
      <Button size="lg" variant="secondary" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen().catch(() => undefined) }} aria-label={t('Fullscreen')}><Maximize2 size={20} /></Button>
      <Button size="lg" variant="secondary" onClick={() => setQueueOpen(true)}><Printer size={20} />{t('Print queue')}{pendingPrints > 0 && <span>{pendingPrints}</span>}</Button>
      <Button size="lg" variant="secondary" onClick={() => setSettingsOpen(true)}><Settings2 size={20} />{t('Settings')}</Button><Button size="lg" variant="secondary" onClick={() => setEndDay(true)}>{t('End day')}</Button>
    </header>
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--color-border-subtle)] p-3"><div className="flex flex-wrap gap-1" role="tablist" aria-label={t('Order queue')}>{(['now', 'scheduled', 'all'] as const).map(value => <Button key={value} size="lg" role="tab" aria-selected={filter === value} variant={filter === value ? 'primary' : 'ghost'} onClick={() => setFilter(value)}>{t({ now: 'Now', scheduled: 'Scheduled', all: 'All orders' }[value])}</Button>)}</div>
      <div className="w-44"><DatePicker value={date} onChange={setDate} /></div><div className="flex gap-1">{['all', 'pickup', 'delivery'].map(value => <Button key={value} size="lg" variant={fulfillment === value ? 'secondary' : 'ghost'} onClick={() => setFulfillment(value)}>{t({ all: 'All', pickup: 'Collection', delivery: 'Delivery' }[value]!)}</Button>)}</div>
      <div className="ml-auto flex min-w-48 flex-1 items-center gap-2 sm:max-w-72"><Search size={18} /><Input aria-label={t('Search orders')} placeholder={t('Name, phone or order number')} value={search} onChange={e => setSearch(e.target.value)} /></div><Button size="lg" variant="ghost" onClick={() => void query.refetch()} loading={query.isFetching} aria-label={t('Refresh')}><RefreshCw size={20} /></Button>
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-[var(--color-text-muted)]"><span>{query.dataUpdatedAt ? `${t('Last updated')} ${format(query.dataUpdatedAt, 'HH:mm:ss')}` : t('Connecting…')} · {t('Last number')}: {query.data?.counter ?? 0}{query.isFetching && <span className="ml-2 text-[var(--color-accent-amber)]">· {t('Updating…')}</span>}</span><Button variant="ghost" size="sm" onClick={alerts.enabled ? alerts.silence : alerts.enable}>{alerts.enabled ? <Bell size={16} /> : <BellOff size={16} />}{t(alerts.enabled ? 'Silence alert' : 'Enable sound')}</Button></div>
    {query.isError && <div role="alert" className="mx-4 mb-3 rounded-lg bg-[var(--color-accent-red-dim)] p-3 text-[var(--color-accent-red)]">{t('Could not refresh orders. Displayed data may be out of date.')} {query.error.message}</div>}
    <main aria-busy={query.isFetching} className="min-h-0 flex-1 overflow-auto p-3 pt-0">{query.isLoading && !query.data ? <p className="p-8 text-center">{t('Loading orders…')}</p> : <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 2xl:min-h-full 2xl:grid-cols-[repeat(4,minmax(0,1fr))_repeat(3,130px)] 2xl:items-stretch">{lanes.map((lane, index) => { const items = visible.filter(o => o.status === lane.status); return <section key={lane.status} aria-label={t(lane.label)} className="flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)]"><div className="flex min-h-14 items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] px-3 py-3"><h2 className="flex items-center gap-2 text-sm font-bold"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: lane.color }} />{t(lane.label)}</h2><span className="text-sm tabular-nums text-[var(--color-text-muted)]">{items.length}</span></div><div className="space-y-3 p-2">{items.map(order => <ReceiverCard key={order.documentId} order={order} currency={restaurant?.currency ?? 'EUR'} now={now} compact={index > 3} onOpen={() => setSelectedId(order.documentId)} />)}{!items.length && <p className="py-6 text-center text-sm text-[var(--color-text-muted)]">{t('No orders')}</p>}</div></section> })}</div>}</main>
    {selected && <ReceiverOrderDetail key={selected.documentId} order={selected} currency={restaurant?.currency ?? 'EUR'} defaultMinutes={Number((restaurant as any)?.bookingPageConfig?.asapCollectionReadyMinutes ?? 15)} onClose={() => setSelectedId(null)} onAccepted={o => void accepted(o)} onPrint={kind => setDuplicate({ order: selected, kind })} />}
    {settingsOpen && <ReceiverSettings settings={preferences} setSettings={setPreferences} device={device} restaurant={restaurant} onClose={() => setSettingsOpen(false)} />}
    {endDay && <Confirmation title={t('End business day?')} busy={command.isPending} onClose={() => setEndDay(false)} onConfirm={() => command.mutate({ action: 'end-day', data: { deviceId: device?.documentId } }, { onSuccess: () => setEndDay(false) })}>{t('Existing orders keep their numbers. The next new order starts at 1. This does not cancel or hide unfinished orders.')}</Confirmation>}
    {duplicate && <Confirmation title={t('Print another ticket?')} busy={print.isPending} onClose={() => setDuplicate(null)} onConfirm={() => void printOrder(duplicate.order, duplicate.kind, true).then(() => setDuplicate(null)).catch(() => undefined)}>{t('Check the printer first. This sends another copy, even if the original ticket already printed.')}</Confirmation>}
    {extraOrder && <Confirmation title={t('Print extra copies?')} busy={print.isPending} onClose={() => setExtraOrder(null)} onConfirm={() => void extraCopies(extraOrder).then(() => setExtraOrder(null)).catch(() => undefined)}>{t('{{count}} extra customer copies', { count: preferences.extraCopies })}</Confirmation>}
    {queueOpen && <Modal open size="lg" title={t('Print queue')} onClose={() => setQueueOpen(false)}><p className="mb-4 text-sm text-[var(--color-text-muted)]">{t('Queued is not printed. Cloud jobs are confirmed only by the printer callback. Check uncertain tickets before retrying.')}</p><div className="space-y-3">{jobs.local.map(job => <div key={job.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--color-border-subtle)] p-3"><div className="mr-auto"><b>{t(job.kind === 'kitchen' ? 'Kitchen ticket' : 'Customer receipt')} #{(job.payload as any).order?.orderNumber}</b><p className="text-sm">{t(job.status)}</p>{job.error && <p className="text-sm text-[var(--color-accent-red)]">{job.error}</p>}</div>{job.status !== 'confirmed' && <><Button size="lg" variant="secondary" disabled={job.status === 'printing'} onClick={() => setRetryJob(job.id)}>{t('Print / retry')}</Button><Button size="lg" variant="secondary" onClick={() => printAction.mutate({ id: job.id, action: 'confirm' })}>{t('Confirm printed')}</Button></>}</div>)}{(jobs.cloud.data ?? []).map(job => <div key={job.documentId} className="rounded-lg border border-[var(--color-border-subtle)] p-3"><p className="break-all text-sm">{job.orderId}</p><b>{t(job.status)}</b>{job.failureReason && <p>{job.failureReason}</p>}</div>)}{!jobs.local.length && !jobs.cloud.data?.length && <p>{t('No print jobs')}</p>}{jobs.cloud.isError && <p role="alert">{jobs.cloud.error.message}</p>}</div></Modal>}
    {retryJob && <Confirmation title={t('Print another ticket?')} busy={printAction.isPending} onClose={() => setRetryJob(null)} onConfirm={() => printAction.mutate({ id: retryJob, action: 'retry' }, { onSuccess: () => setRetryJob(null) })}>{t('Check the printer first. This sends another copy, even if the original ticket already printed.')}</Confirmation>}
  </div>
}
