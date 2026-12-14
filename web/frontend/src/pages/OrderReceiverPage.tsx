import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addDays, format, isToday, parseISO } from 'date-fns'
import { CalendarDays, Check, Printer, Search, Settings2, X } from 'lucide-react'
import { db } from '@/lib/db/database'
import { strapiGet, strapiPost } from '@/lib/strapi'
import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useThemeStore } from '@/lib/store/useThemeStore'
import i18next from 'i18next'
import { useAppStore } from '@/lib/store/useAppStore'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { useUpdateCustomerOrderStatus } from '@/lib/queries/useCustomerOrders'
import { PrinterSetupCard } from './SettingsPage'
import { POSPrintQueueModal, POSPrintQueueWorker, useUnresolvedPrintJobCount } from '@/components/pos/POSPrintQueueModal'
import type { CustomerOrder, CustomerOrderStatus } from '@/lib/types/customerOrder'
import type { BookingPreOrderItem } from '@/lib/types/pos'
import { todayISO } from '@/lib/utils/date'

const lanes: Array<{ status: CustomerOrderStatus; label: string; tone: string }> = [
  { status: 'request', label: 'Nuovi', tone: 'border-sky-400/40 bg-sky-950/30' },
  { status: 'approved', label: 'In preparazione', tone: 'border-amber-400/40 bg-amber-950/20' },
  { status: 'arrived', label: 'Pronti', tone: 'border-emerald-400/40 bg-emerald-950/20' },
  { status: 'in_delivery', label: 'In consegna', tone: 'border-violet-400/40 bg-violet-950/20' },
  { status: 'left', label: 'Ritirato', tone: 'border-slate-500/40 bg-slate-900/40' },
  { status: 'no_show', label: 'Non presentato', tone: 'border-rose-400/40 bg-rose-950/20' },
  { status: 'canceled', label: 'Annullato', tone: 'border-stone-500/40 bg-stone-900/40' },
]

const nextStatus: Partial<Record<CustomerOrderStatus, CustomerOrderStatus>> = { request: 'approved', approved: 'arrived', arrived: 'left', in_delivery: 'left' }

function money(value: unknown, currency: string) {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(Number(value ?? 0))
}

function minutesUntil(order: CustomerOrder) {
  const target = new Date(`${order.date}T${order.time}:00`).getTime()
  return Math.round((target - Date.now()) / 60000)
}

function OrderCard({ order, items, orderNumber, onSelect, compact = false }: { order: CustomerOrder; items: BookingPreOrderItem[]; orderNumber?: number; onSelect: () => void; compact?: boolean }) {
  const mins = minutesUntil(order)
  const urgent = mins < 0 && order.status !== 'left' && order.status !== 'canceled'
  return <button type="button" onClick={onSelect} className={`relative w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-left shadow-lg transition hover:border-amber-400/60 active:scale-[.99] ${compact ? 'px-3 py-2' : 'p-5'}`}>
    <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className={`font-black uppercase tracking-wider text-amber-400 ${compact ? 'text-xs' : 'text-sm'}`}>Ordine #{orderNumber ?? '—'}</p>{!compact && <><p className="truncate text-xl font-bold text-[var(--color-text-primary)]">{order.guest?.name || 'Cliente'}</p><p className="mt-1 text-sm text-[var(--color-text-secondary)]">{order.time} · {isToday(parseISO(order.date)) ? 'Oggi' : format(parseISO(order.date), 'dd/MM/yyyy')}</p></>}</div><span className={`font-bold text-[var(--color-text-primary)] ${compact ? 'text-base' : 'text-xl'}`}>{money(order.total ?? order.subtotal, 'EUR')}</span></div>
    {!compact && <>
    <div className="mt-3 flex items-center justify-between text-sm"><span className={urgent ? 'font-bold text-rose-300' : 'text-slate-300'}>{mins < 0 ? `In ritardo di ${Math.abs(mins)} min` : `Tra ${mins} min`}</span><span className="text-slate-400">{items.reduce((n, i) => n + Number(i.quantity || 1), 0)} articoli</span></div>
    {order.fulfillmentMethod === 'delivery' && <span className="mt-3 inline-flex rounded-full bg-violet-400/15 px-3 py-1 text-xs font-bold text-violet-200">CONSEGNA</span>}
    </>}
  </button>
}

function ReceiverPrinterSettings() {
  const [deviceId] = useState(() => { try { return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? '{}')?.documentId ?? '' } catch { return '' } })
  const [serial, setSerial] = useState(() => { try { return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? '{}')?.printerConfig?.serialNumber ?? '' } catch { return '' } })
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => { if (!deviceId || !serial.trim()) return; setBusy(true); setStatus('Salvataggio…'); try { await strapiPost(`/api/pos-devices/${deviceId}/printer-config`, { serialNumber: serial.trim().toUpperCase(), enabled: true }); setSerial(serial.trim().toUpperCase()); setStatus('Stampante collegata'); } catch (error: any) { setStatus(error?.message ?? 'Errore di collegamento') } finally { setBusy(false) } }
  const bind = async () => { if (!deviceId) return; setBusy(true); setStatus('Verifica SUNMI…'); try { const response: any = await strapiPost(`/api/pos-devices/${deviceId}/printer-bind`, {}); const result = response?.data?.result; setStatus(result?.code === '10000' || result?.code === 10000 ? 'Stampante associata a SUNMI' : `${result?.code ?? 'Errore'}: ${result?.msg ?? 'binding non riuscito'}`) } catch (error: any) { setStatus(error?.message ?? 'Errore SUNMI') } finally { setBusy(false) } }
  const test = async () => { if (!serial.trim()) return; setBusy(true); setStatus('Invio test…'); try { await strapiPost('/api/sunmi/print-test', { msn: serial.trim().toUpperCase(), text: 'ORDEVO — TEST STAMPA' }); setStatus('Test messo in coda'); } catch (error: any) { setStatus(error?.message ?? 'Test non riuscito') } finally { setBusy(false) } }
  return <div className="space-y-3"><label className="block text-sm font-bold text-slate-200">Numero seriale NT311<input value={serial} onChange={(e) => setSerial(e.target.value.toUpperCase())} placeholder="N411245U00559" className="mt-2 h-12 w-full rounded-xl border border-white/10 bg-[#0b0d12] px-3 font-mono text-base text-white outline-none focus:border-amber-400" /></label><div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><button type="button" disabled={busy || !serial.trim()} onClick={() => void save()} className="h-12 rounded-xl bg-white/10 font-bold disabled:opacity-40">Collega</button><button type="button" disabled={busy || !serial.trim() || !deviceId} onClick={() => void bind()} className="h-12 rounded-xl bg-amber-400 font-bold text-black disabled:opacity-40">Associa SUNMI</button><button type="button" disabled={busy || !serial.trim()} onClick={() => void test()} className="h-12 rounded-xl bg-emerald-400 font-bold text-black disabled:opacity-40">Test stampa</button></div>{status && <p className="rounded-xl bg-white/5 p-3 text-sm text-slate-300">{status}</p>}</div>
}

function ReceiverAdvancedSettings({ onClose }: { onClose: () => void }) {
  const setThemeMode = useThemeStore((s) => s.setMode)
  const [autoPrintBookings, setAutoPrintBookings] = useState(() => localStorage.getItem('ordevo_receiver_auto_print_bookings') !== 'false')
  const [autoPrintOrders, setAutoPrintOrders] = useState(() => localStorage.getItem('ordevo_receiver_auto_print_orders') !== 'false')
  const [printReadyTime, setPrintReadyTime] = useState(() => localStorage.getItem('ordevo_receiver_print_ready_time') !== 'false')
  const [extraTickets, setExtraTickets] = useState(() => Number(localStorage.getItem('ordevo_receiver_extra_tickets') || 0))
  const [pollInterval, setPollInterval] = useState(() => Number(localStorage.getItem('ordevo_receiver_poll_interval') || 10))
  const [sound, setSound] = useState(() => localStorage.getItem('ordevo_receiver_sound') !== 'false')
  const [vibration, setVibration] = useState(() => localStorage.getItem('ordevo_receiver_vibration') !== 'false')
  const [language, setLanguage] = useState(() => localStorage.getItem('ordevo_receiver_language') || 'it')
  const [theme, setTheme] = useState(() => localStorage.getItem('ordevo_receiver_theme') || 'dark')
  const save = () => { const values: Record<string, string> = { auto_print_bookings: String(autoPrintBookings), auto_print_orders: String(autoPrintOrders), print_ready_time: String(printReadyTime), extra_tickets: String(extraTickets), poll_interval: String(pollInterval), sound: String(sound), vibration: String(vibration), language, theme }; Object.entries(values).forEach(([key, value]) => localStorage.setItem(`ordevo_receiver_${key}`, value)); i18next.changeLanguage(language); setThemeMode(theme as 'dark' | 'light'); onClose() }
  const Toggle = ({ label, value, setValue }: { label: string; value: boolean; setValue: (value: boolean) => void }) => <button type="button" onClick={() => setValue(!value)} className="flex min-h-14 w-full items-center justify-between rounded-xl bg-white/5 px-4 text-left text-base font-bold"><span>{label}</span><span className={`h-8 w-14 rounded-full p-1 ${value ? 'bg-emerald-400' : 'bg-slate-600'}`}><span className={`block h-6 w-6 rounded-full bg-white transition ${value ? 'translate-x-6' : ''}`} /></span></button>
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"><div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-white/10 bg-[#171b24] p-6"><div className="flex items-center justify-between"><div><h2 className="text-2xl font-black">Tutte le impostazioni</h2><p className="mt-1 text-sm text-slate-400">Configurazione equivalente al ricevitore nativo</p></div><button type="button" onClick={onClose}><X /></button></div><div className="mt-6 grid gap-4 md:grid-cols-2"><section className="space-y-3 rounded-2xl bg-black/20 p-4"><h3 className="text-lg font-black">Stampa automatica</h3><Toggle label="Stampa ordini automaticamente" value={autoPrintOrders} setValue={setAutoPrintOrders} /><Toggle label="Stampa prenotazioni" value={autoPrintBookings} setValue={setAutoPrintBookings} /><Toggle label="Stampa tempo stimato di preparazione" value={printReadyTime} setValue={setPrintReadyTime} /><label className="block rounded-xl bg-white/5 p-4 font-bold">Copie extra ricevuta<select value={extraTickets} onChange={(e) => setExtraTickets(Number(e.target.value))} className="mt-2 h-12 w-full rounded-lg bg-[#0b0d12] px-3"><option value={0}>Nessuna</option><option value={1}>1 copia extra</option><option value={2}>2 copie extra</option><option value={3}>3 copie extra</option></select></label></section><section className="space-y-3 rounded-2xl bg-black/20 p-4"><h3 className="text-lg font-black">Avvisi e aggiornamento</h3><Toggle label="Suono per nuovi ordini" value={sound} setValue={setSound} /><Toggle label="Vibrazione / feedback" value={vibration} setValue={setVibration} /><label className="block rounded-xl bg-white/5 p-4 font-bold">Intervallo aggiornamento<select value={pollInterval} onChange={(e) => setPollInterval(Number(e.target.value))} className="mt-2 h-12 w-full rounded-lg bg-[#0b0d12] px-3"><option value={10}>10 secondi</option><option value={15}>15 secondi</option><option value={30}>30 secondi</option><option value={60}>60 secondi</option></select></label></section><section className="space-y-3 rounded-2xl bg-black/20 p-4"><h3 className="text-lg font-black">Lingua e aspetto</h3><label className="block rounded-xl bg-white/5 p-4 font-bold">Lingua<select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-2 h-12 w-full rounded-lg bg-[#0b0d12] px-3"><option value="it">Italiano</option><option value="en">English</option><option value="fr">Français</option><option value="ar">العربية</option></select></label><label className="block rounded-xl bg-white/5 p-4 font-bold">Tema<select value={theme} onChange={(e) => setTheme(e.target.value)} className="mt-2 h-12 w-full rounded-lg bg-[#0b0d12] px-3"><option value="dark">Scuro</option><option value="light">Chiaro</option></select></label></section><section className="space-y-3 rounded-2xl bg-black/20 p-4"><h3 className="text-lg font-black">Stampante e diagnostica</h3><ReceiverPrinterSettings /></section></div><button type="button" onClick={save} className="mt-6 h-14 w-full rounded-xl bg-amber-400 text-lg font-black text-black">Salva tutte le impostazioni</button></div></div>
}

export default function OrderReceiverPage() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  const { data: restaurantResp } = useMyRestaurant()
  const updateStatus = useUpdateCustomerOrderStatus()
  const [date, setDate] = useState(todayISO())
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<CustomerOrder | null>(null)
  const [acceptMinutes, setAcceptMinutes] = useState(20)
  const [settings, setSettings] = useState(false)
  const [advancedSettings, setAdvancedSettings] = useState(false)
  const [printQueueOpen, setPrintQueueOpen] = useState(false)
  const [printCopies, setPrintCopies] = useState(() => Number(localStorage.getItem('ordevo_receiver_print_copies') || 1))
  const [kitchenReceipt, setKitchenReceipt] = useState(() => localStorage.getItem('ordevo_receiver_kitchen_receipt') !== 'false')
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const [sequenceResetAt, setSequenceResetAt] = useState(() => localStorage.getItem('ordevo_receiver_sequence_reset_at') ?? '')
  const allOrders = useLiveQuery(() => db.customerOrders.toArray(), [])
  const allItems = useLiveQuery(() => db.preOrderItems.toArray(), [])
  const currency = (restaurantResp as any)?.data?.[0]?.currency ?? 'EUR'

  useEffect(() => {
    if (!restaurantId) return
    let cancelled = false
    const sync = async () => {
      const resp = await strapiGet<CustomerOrder[]>('/api/customer-orders', { filters: { restaurant: { documentId: { $eq: restaurantId } }, date: { $gte: todayISO(), $lte: format(addDays(new Date(), 60), 'yyyy-MM-dd') } }, populate: { guest: true, preOrderItems: { populate: { menuItem: true, variant: true } } }, pagination: { pageSize: 500 }, sort: ['dateTime:asc'] })
      if (cancelled) return
      const orders = ((resp as any).data ?? resp) as CustomerOrder[]
      await db.customerOrders.bulkPut(orders)
      await db.preOrderItems.bulkPut(orders.flatMap((o) => (o.preOrderItems ?? []).map((i) => ({ ...i, orderDocumentId: o.documentId }))) as BookingPreOrderItem[])
      setLastSync(new Date())
    }
    void sync(); const timer = window.setInterval(() => void sync(), 10000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [restaurantId])

  const itemsByOrder = useMemo(() => { const m = new Map<string, BookingPreOrderItem[]>(); for (const i of allItems ?? []) { const k = i.orderDocumentId ?? ''; m.set(k, [...(m.get(k) ?? []), i]) } return m }, [allItems])
  const orders = useMemo(() => (allOrders ?? []).filter((o) => o.date === date && (!search || `${o.guest?.name ?? ''} ${o.guest?.phone ?? ''}`.toLowerCase().includes(search.toLowerCase()))), [allOrders, date, search])
  const orderNumbers = useMemo(() => { const map = new Map<string, number>(); const visible = orders.filter((o) => !sequenceResetAt || o.createdAt > sequenceResetAt).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt)); visible.forEach((o, index) => map.set(o.documentId, index + 1)); return map }, [orders, sequenceResetAt])
  const endDay = () => setConfirmEndDay(true)
  const confirmEndDayAction = () => { const reset = new Date().toISOString(); localStorage.setItem('ordevo_receiver_sequence_reset_at', reset); setSequenceResetAt(reset); setConfirmEndDay(false) }
  const saveSettings = () => { localStorage.setItem('ordevo_receiver_print_copies', String(printCopies)); localStorage.setItem('ordevo_receiver_kitchen_receipt', String(kitchenReceipt)); setSettings(false) }
  useUiLanguage()
  const [confirmAction, setConfirmAction] = useState<CustomerOrderStatus | null>(null)
  const [confirmEndDay, setConfirmEndDay] = useState(false)
  const changeStatus = async (status: CustomerOrderStatus) => { if (!selected) return; if (status === 'canceled' || status === 'no_show') { setConfirmAction(status); return } await updateStatus.mutateAsync({ documentId: selected.documentId, status, estimatedReadyMinutes: status === 'approved' ? acceptMinutes : undefined }); setSelected(null) }
  const confirmDestructive = async () => { if (!confirmAction || !selected) return; await updateStatus.mutateAsync({ documentId: selected.documentId, status: confirmAction }); setConfirmAction(null); setSelected(null) }

  const queueCount = useUnresolvedPrintJobCount()
  const dateChoices = [date, format(addDays(parseISO(date), 1), 'yyyy-MM-dd'), format(addDays(parseISO(date), 2), 'yyyy-MM-dd')]
  return <div className="flex h-dvh flex-col overflow-hidden bg-[var(--color-bg-base)] text-[var(--color-text-primary)]">
    <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-5 py-4"><div className="mr-auto"><h1 className="text-2xl font-black tracking-tight">Order receiver</h1><p className="text-sm text-[var(--color-text-secondary)]">Ritiro e consegne · {lastSync ? `sincronizzato ${lastSync.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : 'sincronizzazione...'}</p></div><div className="flex h-12 items-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1"><CalendarDays className="mx-2 h-5 w-5 text-[var(--color-text-muted)]" />{dateChoices.map((choice, index) => <button key={choice} type="button" onClick={() => setDate(choice)} className={`h-10 rounded-lg px-3 text-sm font-bold ${choice === date ? 'bg-amber-400 text-black' : 'text-[var(--color-text-secondary)] hover:bg-white/10'}`}>{index === 0 ? 'Oggi' : format(parseISO(choice), 'dd/MM')}</button>)}</div><label className="flex h-12 w-64 items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3"><Search className="h-5 w-5 text-[var(--color-text-muted)]" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cerca cliente o telefono" className="w-full bg-transparent text-base text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-muted)]" /></label><button type="button" onClick={endDay} className="flex h-12 items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 font-bold text-rose-300">Fine giornata</button><button type="button" onClick={() => setSettings(true)} className="flex h-12 items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 font-bold"><Settings2 className="h-5 w-5" /> Impostazioni {queueCount > 0 && <span className="rounded-full bg-amber-400 px-2 text-xs text-black">{queueCount}</span>}</button></header>
    <main className="min-h-0 flex-1 overflow-auto p-4"><div className="grid min-h-[calc(100%-124px)] min-w-[1180px] grid-cols-4 gap-4">{lanes.slice(0, 4).map((lane) => { const laneOrders = orders.filter((o) => o.status === lane.status); return <section key={lane.status} className={`flex min-h-0 flex-col rounded-2xl border ${lane.tone}`}><div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-4"><h2 className="text-lg font-black">{lane.label}</h2><span className="rounded-full bg-white/10 px-3 py-1 text-sm font-black">{laneOrders.length}</span></div><div className="min-h-0 space-y-4 overflow-y-auto p-4">{laneOrders.map((o) => <OrderCard key={o.documentId} order={o} orderNumber={orderNumbers.get(o.documentId)} items={itemsByOrder.get(o.documentId) ?? []} onSelect={() => setSelected(o)} />)}{laneOrders.length === 0 && <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">Vuoto</p>}</div></section> })}</div><div className="mt-3 grid min-w-[1180px] grid-cols-3 gap-3">{lanes.slice(4).map((lane) => { const laneOrders = orders.filter((o) => o.status === lane.status); return <section key={lane.status} className={`rounded-2xl border ${lane.tone} p-2`}><div className="mb-2 flex justify-between px-2 text-sm font-bold"><span>{lane.label}</span><span>{laneOrders.length}</span></div><div className="space-y-1">{laneOrders.map((o) => <OrderCard key={o.documentId} order={o} orderNumber={orderNumbers.get(o.documentId)} items={itemsByOrder.get(o.documentId) ?? []} compact onSelect={() => setSelected(o)} />)}</div></section> })}</div></main>
    {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setSelected(null)}><div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 bg-[#171b24] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-start justify-between"><div><p className="text-3xl font-black">{selected.guest?.name || 'Cliente'}</p><p className="mt-1 text-slate-400">{selected.date} · {selected.time} · {selected.guest?.phone}</p></div><button type="button" onClick={() => setSelected(null)} className="rounded-xl p-2 hover:bg-white/10"><X /></button></div><div className="mt-6 space-y-3 rounded-2xl bg-black/20 p-4">{(itemsByOrder.get(selected.documentId) ?? []).map((i) => <div key={i.documentId} className="flex justify-between border-b border-white/10 py-3 text-lg"><span><b>{i.quantity}×</b> {i.menuItem?.name ?? 'Articolo'}{i.variant?.name ? ` · ${i.variant.name}` : ''}</span><span>{money(Number(i.menuItem?.basePrice ?? 0) * Number(i.quantity ?? 1), currency)}</span></div>)}<div className="flex justify-between pt-2 text-xl font-black"><span>Totale</span><span>{money(selected.total ?? selected.subtotal, currency)}</span></div></div>{selected.comment && <p className="mt-4 rounded-xl bg-amber-400/10 p-4 text-amber-100">Nota: {selected.comment}</p>}<div className="mt-6 flex flex-wrap gap-3">{selected.status === 'request' && <><label className="flex h-14 items-center gap-3 rounded-xl bg-white/10 px-4 text-base font-bold">Tempo preparazione <select value={acceptMinutes} onChange={(e) => setAcceptMinutes(Number(e.target.value))} className="rounded-lg bg-[#0b0d12] p-2"><option value={15}>15 min</option><option value={20}>20 min</option><option value={30}>30 min</option><option value={45}>45 min</option></select></label><button type="button" onClick={() => void changeStatus('approved')} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 text-lg font-black text-black"><Check /> Accetta ordine</button></>}{nextStatus[selected.status] && selected.status !== 'request' && <button type="button" onClick={() => void changeStatus(nextStatus[selected.status]!)} className="h-14 flex-1 rounded-xl bg-emerald-400 px-5 text-lg font-black text-black">{nextStatus[selected.status] === 'arrived' ? 'Segna pronto' : 'Segna ritirato'}</button>}<button type="button" onClick={() => void changeStatus('canceled')} className="h-14 rounded-xl border border-rose-400/40 px-5 text-lg font-bold text-rose-200">Annulla</button></div></div></div>}
    {settings && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4"><div className="w-full max-w-3xl rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-6"><div className="flex items-center justify-between"><h2 className="text-2xl font-black">Impostazioni ricevitore</h2><button type="button" onClick={() => setSettings(false)}><X /></button></div><div className="mt-6 grid gap-5 md:grid-cols-2"><div className="space-y-5"><label className="block text-lg font-bold">Copie ricevuta cucina<select value={printCopies} onChange={(e) => setPrintCopies(Math.max(1, Math.min(3, Number(e.target.value))))} className="mt-2 h-14 w-full rounded-xl bg-[var(--color-bg-elevated)] px-4"><option value={1}>1 copia</option><option value={2}>2 copie</option><option value={3}>3 copie</option></select></label><label className="flex items-center justify-between rounded-xl bg-[var(--color-bg-elevated)] p-4 text-lg font-bold">Ricevuta cucina<button type="button" onClick={() => setKitchenReceipt((v) => !v)} className={`h-8 w-14 rounded-full p-1 ${kitchenReceipt ? 'bg-emerald-400' : 'bg-slate-600'}`}><span className={`block h-6 w-6 rounded-full bg-white transition ${kitchenReceipt ? 'translate-x-6' : ''}`} /></button></label><button type="button" onClick={() => setAdvancedSettings(true)} className="h-14 w-full rounded-xl border border-[var(--color-border-subtle)] font-bold">Altre impostazioni ricevitore</button></div><div><PrinterSetupCard restaurant={(restaurantResp as any)?.data?.[0] ?? { name: 'Restaurant' }} /></div></div><button type="button" onClick={saveSettings} className="mt-6 h-14 w-full rounded-xl bg-amber-400 text-lg font-black text-black">Salva impostazioni</button></div></div>}
    <POSPrintQueueWorker />
    {queueCount > 0 && <button type="button" onClick={() => setPrintQueueOpen(true)} className="fixed bottom-4 right-4 z-40 rounded-full bg-amber-400 px-4 py-3 text-sm font-black text-black shadow-xl">Stampa: {queueCount}</button>}
    {printQueueOpen && <POSPrintQueueModal onClose={() => setPrintQueueOpen(false)} />}
    {confirmEndDay && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4"><div className="w-full max-w-md rounded-3xl border border-white/10 bg-[var(--color-bg-surface)] p-6 shadow-2xl"><h2 className="text-2xl font-black text-[var(--color-text-primary)]">{translateUi('End business day?')}</h2><p className="mt-3 text-[var(--color-text-secondary)]">{translateUi('The receiver order number will restart from 1.')}</p><div className="mt-6 flex gap-3"><button type="button" onClick={() => setConfirmEndDay(false)} className="h-14 flex-1 rounded-xl border border-white/15 font-bold">{translateUi('Back')}</button><button type="button" onClick={confirmEndDayAction} className="h-14 flex-1 rounded-xl bg-rose-500 font-black text-white">{translateUi('Confirm')}</button></div></div></div>}
    {confirmAction && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4"><div className="w-full max-w-md rounded-3xl border border-white/10 bg-[var(--color-bg-surface)] p-6 shadow-2xl"><h2 className="text-2xl font-black text-[var(--color-text-primary)]">{translateUi('Are you sure?')}</h2><p className="mt-3 text-[var(--color-text-secondary)]">{translateUi(confirmAction === 'canceled' ? 'This order will be canceled.' : 'This order will be marked as no-show.')}</p><div className="mt-6 flex gap-3"><button type="button" onClick={() => setConfirmAction(null)} className="h-14 flex-1 rounded-xl border border-white/15 font-bold">{translateUi('Back')}</button><button type="button" onClick={() => void confirmDestructive()} className="h-14 flex-1 rounded-xl bg-rose-500 font-black text-white">{translateUi('Confirm')}</button></div></div></div>}
    {advancedSettings && <ReceiverAdvancedSettings onClose={() => setAdvancedSettings(false)} />}
  </div>
}
