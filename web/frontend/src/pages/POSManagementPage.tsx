import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useMemo, useState, type ReactNode } from 'react'
import { Activity, BarChart3, ChevronDown, Clock3, History, KeyRound, Link2, MonitorSmartphone, Plus, Power, PowerOff, RotateCcw, Search, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { POSReportsView } from '@/components/pos/POSReportsView'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { useCreatePOSDevice, useLinkPOSDevice, usePOSDevices, useRestorePOSDevice, useRevokePOSDevice, useSetPOSDeviceStatus, useTrashPOSDevice, useUpdatePOSPrinterConfig, useUpdatePOSSlotSettings } from '@/lib/queries/usePOSDevices'
import { formatRelative } from '@/lib/utils/date'
import { POSAccessEditor } from '@/components/pos/POSAccessEditor'
import type { POSDevice } from '@/lib/queries/usePOSDevices'
import { useMenuItems } from '@/lib/queries/usePOS'
import type { MenuItem } from '@/lib/types/pos'
import { useMyRestaurant, useUpdateRestaurant } from '@/lib/queries/useRestaurants'

type PortalTab = 'systems' | 'reports'
const typeLabel = (type: string) => type === 'standalone' ? 'Standalone counter' : type === 'integrated' ? 'With tables' : type === 'slot_driven' ? 'Slot driven' : type === 'order_receiver' ? 'Order receiver' : 'Hybrid'
type SlotSettings = NonNullable<POSDevice['slotSettings']>
const defaultSlotSettings = (): SlotSettings => ({ intervalMinutes: 60, defaultCapacity: 10, startTime: '09:00', endTime: '23:00', allowOverbooking: false, externalOrderHandling: 'automatic', capacityMode: 'orders', capacityUnitLabel: 'pizzas', defaultItemWeight: 0, itemWeights: {}, variantWeights: {} })

function SlotSettingsEditor({ value, onChange, menuItems }: { value: SlotSettings; onChange: (value: SlotSettings) => void; menuItems: MenuItem[] }) {
  useUiLanguage()
  const [weightsOpen, setWeightsOpen] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const [bulkWeight, setBulkWeight] = useState('')

  const setWeight = (kind: 'itemWeights' | 'variantWeights', key: string, raw: string) => {
    const weights = { ...(value[kind] ?? {}) }
    if (raw === '') delete weights[key]
    else weights[key] = Math.max(0, Number(raw) || 0)
    onChange({ ...value, [kind]: weights })
  }
  const applyCategoryWeight = (items: MenuItem[]) => {
    if (bulkWeight === '') return
    const weight = Math.max(0, Number(bulkWeight) || 0)
    const itemWeights = { ...(value.itemWeights ?? {}) }
    const variantWeights = { ...(value.variantWeights ?? {}) }
    items.forEach((item) => { itemWeights[item.documentId] = weight; (item.variants ?? []).forEach((variant) => { variantWeights[variant.documentId] = weight }) })
    onChange({ ...value, itemWeights, variantWeights })
  }
  const filteredItems = useMemo(() => menuItems.filter((item) => item.name.toLowerCase().includes(productSearch.trim().toLowerCase())), [menuItems, productSearch])
  const groupedItems = useMemo(() => [...filteredItems.reduce((groups, item) => { const key = item.category?.name || translateUi('Uncategorized'); groups.set(key, [...(groups.get(key) ?? []), item]); return groups }, new Map<string, MenuItem[]>())], [filteredItems])
  const fieldClass = 'mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2'
  const Section = ({ title, description, children }: { title: string; description: string; children: ReactNode }) => <section className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-xs text-[var(--color-text-muted)]">{description}</p><div className="mt-4">{children}</div></section>
  return <div className="space-y-4">
    <Section title={translateUi('Schedule')} description={translateUi('Choose when slots are offered and how long each slot lasts.') }><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs">{translateUi('Slot length')}<select value={value.intervalMinutes} onChange={(e) => onChange({ ...value, intervalMinutes: Number(e.target.value) })} className={fieldClass}><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">{translateUi('1 hour')}</option><option value="90">90 min</option><option value="120">{translateUi('2 hours')}</option></select></label><label className="text-xs">{translateUi('First slot')}<input type="time" value={value.startTime} onChange={(e) => onChange({ ...value, startTime: e.target.value })} className={fieldClass} /></label><label className="text-xs">{translateUi('Last slot ends')}<input type="time" value={value.endTime} onChange={(e) => onChange({ ...value, endTime: e.target.value })} className={fieldClass} /></label><label className="text-xs">{translateUi('Capacity per slot')}<input type="number" min="0.01" step="0.25" value={value.defaultCapacity} onChange={(e) => onChange({ ...value, defaultCapacity: Number(e.target.value) })} className={fieldClass} /></label></div><div className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-accent-amber)]/30 bg-[var(--color-accent-amber-dim)] px-3 py-2 text-sm">{value.intervalMinutes} {translateUi('minute slots')} · {value.defaultCapacity} {value.capacityUnitLabel || translateUi('orders')} · {value.startTime || '—'}–{value.endTime || '—'}</div></Section>
    <Section title={translateUi('Capacity rules')} description={translateUi('Define what consumes capacity in each slot.') }><div className="grid gap-3 sm:grid-cols-3"><label className="text-xs">{translateUi('How capacity is calculated')}<select value={value.capacityMode ?? 'orders'} onChange={(e) => onChange({ ...value, capacityMode: e.target.value as SlotSettings['capacityMode'] })} className={fieldClass}><option value="orders">{translateUi('One order')}</option><option value="weighted_items">{translateUi('Weighted menu items')}</option></select></label>{value.capacityMode === 'weighted_items' && <><label className="text-xs">{translateUi('Capacity unit')}<input value={value.capacityUnitLabel ?? ''} onChange={(e) => onChange({ ...value, capacityUnitLabel: e.target.value })} placeholder={translateUi('pizzas, trays, oven spaces')} className={fieldClass} /></label><label className="text-xs">{translateUi('Default capacity units')}<input type="number" min="0" step="0.25" value={value.defaultItemWeight ?? 0} onChange={(e) => onChange({ ...value, defaultItemWeight: Math.max(0, Number(e.target.value) || 0) })} className={fieldClass} /></label></>}</div></Section>
    <Section title={translateUi('Incoming phone orders')} description={translateUi('Choose whether SheAnswers orders are accepted immediately or reviewed by staff.') }><div className="grid gap-3 md:grid-cols-2"><button type="button" onClick={() => onChange({ ...value, externalOrderHandling: 'automatic' })} className={`rounded-[var(--radius-md)] border p-4 text-left ${value.externalOrderHandling !== 'manual' ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]' : 'border-[var(--color-border-subtle)]'}`}><p className="font-semibold">{translateUi('Automatically accept')}</p><p className="mt-1 text-xs text-[var(--color-text-muted)]">{translateUi('Orders are added to the selected slot immediately.')}</p></button><button type="button" onClick={() => onChange({ ...value, externalOrderHandling: 'manual' })} className={`rounded-[var(--radius-md)] border p-4 text-left ${value.externalOrderHandling === 'manual' ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)]' : 'border-[var(--color-border-subtle)]'}`}><p className="font-semibold">{translateUi('Review before accepting')}</p><p className="mt-1 text-xs text-[var(--color-text-muted)]">{translateUi('Alert staff with the customer name, phone, items and requested slot.')}</p></button></div></Section>
    {value.capacityMode === 'weighted_items' && <section className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-gradient-to-br from-[var(--color-bg-surface)] to-[var(--color-bg-elevated)] shadow-sm"><button type="button" onClick={() => setWeightsOpen((open) => !open)} className="flex w-full items-center justify-between p-5 text-left"><span><span className="text-lg font-bold">{translateUi('Product capacity weights')}</span><span className="mt-1 block max-w-2xl text-sm text-[var(--color-text-muted)]">{translateUi('Fine-tune how much production capacity each product uses.')}</span></span><ChevronDown className={`h-5 w-5 transition-transform ${weightsOpen ? 'rotate-180' : ''}`} /></button>{weightsOpen && <div className="border-t border-[var(--color-border-subtle)] p-5"><div className="mb-5 flex flex-wrap items-center gap-3"><div className="relative min-w-64 flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--color-text-muted)]" /><input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder={translateUi('Search products')} className={`${fieldClass} h-10 pl-9`} /></div><span className="rounded-full bg-[var(--color-bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text-secondary)]">{filteredItems.length} {translateUi('products')}</span></div><div className="max-h-[30rem] space-y-5 overflow-y-auto pr-1">{groupedItems.map(([category, items]) => <div key={category} className="overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] shadow-sm"><div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3"><div className="mr-auto"><p className="text-base font-bold">{category}</p><p className="text-xs text-[var(--color-text-muted)]">{items.length} {translateUi('products in this category')}</p></div><div className="flex items-center gap-2"><input aria-label={translateUi('Bulk capacity weight')} value={bulkWeight} onChange={(e) => setBulkWeight(e.target.value)} type="number" min="0" step="0.25" placeholder={String(value.defaultItemWeight ?? 0)} className="w-20 rounded-lg border bg-[var(--color-bg-surface)] px-2 py-1.5 text-right text-sm" /><Button size="sm" variant="secondary" onClick={() => applyCategoryWeight(items)}>{translateUi('Apply to category')}</Button></div></div><div className="grid gap-2 p-3 sm:grid-cols-2">{items.map((item) => <div key={item.documentId} className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 transition-colors hover:border-[var(--color-accent-amber)]/60"><div className="flex items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-amber-dim)] text-sm font-black text-[var(--color-accent-amber)]">{item.name.slice(0, 1).toUpperCase()}</div><span className="min-w-0 flex-1 truncate text-base font-bold">{item.name}</span><input aria-label={translateUi('{{value0}} capacity weight', { value0: item.name })} type="number" min="0" step="0.25" value={value.itemWeights?.[item.documentId] ?? ''} onChange={(e) => setWeight('itemWeights', item.documentId, e.target.value)} placeholder={String(value.defaultItemWeight ?? 0)} className="w-20 rounded-lg border bg-[var(--color-bg-surface)] px-2 py-1.5 text-right" /></div>{(item.variants ?? []).length > 0 && <div className="mt-3 space-y-1.5 border-t border-[var(--color-border-subtle)] pt-2">{item.variants.map((variant) => <label key={variant.documentId} className="flex items-center gap-3 pl-12 text-sm text-[var(--color-text-secondary)]"><span className="min-w-0 flex-1 truncate">{variant.name}</span><input aria-label={translateUi('{{value0}} {{value1}} capacity weight', { value0: item.name, value1: variant.name })} type="number" min="0" step="0.25" value={value.variantWeights?.[variant.documentId] ?? ''} onChange={(e) => setWeight('variantWeights', variant.documentId, e.target.value)} placeholder={String(value.itemWeights?.[item.documentId] ?? value.defaultItemWeight ?? 0)} className="w-20 rounded-lg border bg-[var(--color-bg-surface)] px-2 py-1 text-right text-sm" /></label>)}</div>}</div>)}</div></div>)}{filteredItems.length === 0 && <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">{translateUi('No products found')}</p>}</div></div>}</section>}
  </div>
}

export default function POSManagementPage() {
  useUiLanguage()

  const [searchParams] = useSearchParams()
  const scannedCode = (searchParams.get('posCode') ?? '').replace(/\D/g, '').slice(0, 6)
  const [tab, setTab] = useState<PortalTab>('systems')
  const [creating, setCreating] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  const emptyDraft = () => ({ deviceName: '', posType: 'hybrid', station: 'front-counter', slotSettings: defaultSlotSettings() })
  const [draft, setDraft] = useState(emptyDraft)
  const [linkingId, setLinkingId] = useState('')
  const [pairingCode, setPairingCode] = useState(scannedCode)
  const [accessDevice, setAccessDevice] = useState<POSDevice | null>(null)
  const [editingSlotsId, setEditingSlotsId] = useState('')
  const [slotDraft, setSlotDraft] = useState<SlotSettings>(defaultSlotSettings)
  const devicesQuery = usePOSDevices()
  const menuItemsQuery = useMenuItems()
  const menuItems = menuItemsQuery.data?.data ?? []
  const restaurantQuery = useMyRestaurant()
  const updateRestaurant = useUpdateRestaurant()
  const productionSettings = restaurantQuery.data?.data?.[0]?.productionSettings ?? {}
  const createPOS = useCreatePOSDevice()
  const linkPOS = useLinkPOSDevice()
  const unlinkPOS = useRevokePOSDevice()
  const setStatus = useSetPOSDeviceStatus()
  const trashPOS = useTrashPOSDevice()
  const restorePOS = useRestorePOSDevice()
  const updateSlotSettings = useUpdatePOSSlotSettings()
  const updatePrinterConfig = useUpdatePOSPrinterConfig()
  const [printerDrafts, setPrinterDrafts] = useState<Record<string, string>>({})
  const allDevices = devicesQuery.data?.data ?? []
  const devices = allDevices.filter((device) => showTrash ? device.status === 'deleted' : device.status !== 'deleted')
  const trashCount = allDevices.filter((device) => device.status === 'deleted').length

  const create = () => createPOS.mutate(draft, {
    onSuccess: (response) => {
      toast.success(translateUi("{{value0}} created and ready to link", { value0: response.data.deviceName }))
      setCreating(false)
      setDraft(emptyDraft())
    },
    onError: (error) => toast.error(error.message),
  })

  const link = (documentId: string) => {
    const code = pairingCode.replace(/\D/g, '')
    if (code.length !== 6) return toast.error(translateUi("Enter the six-digit code shown on terminal.html."))
    linkPOS.mutate({ documentId, code }, {
      onSuccess: () => { toast.success(translateUi("Physical device linked successfully")); setLinkingId(''); setPairingCode('') },
      onError: (error) => toast.error(error.message),
    })
  }

  const editSlots = (device: POSDevice) => {
    setEditingSlotsId(device.documentId)
    setSlotDraft({ ...defaultSlotSettings(), ...(device.slotSettings ?? {}) })
  }

  const saveSlots = (device: POSDevice) => updateSlotSettings.mutate({ documentId: device.documentId, slotSettings: slotDraft }, {
    onSuccess: () => { toast.success(translateUi("{{value0}} slot schedule updated", { value0: device.deviceName })); setEditingSlotsId('') },
    onError: (error) => toast.error(error.message),
  })

  const saveProductionSettings = (patch: Record<string, unknown>) => {
    const restaurant = restaurantQuery.data?.data?.[0]
    if (!restaurant) return
    updateRestaurant.mutate({ documentId: restaurant.documentId, productionSettings: { ...productionSettings, ...patch } })
  }

  return (
    <div className="space-y-5">
      <PageHeader title={translateUi("POS management")} description={translateUi("Create POS systems first, then assign each one to a physical terminal. Sales are handled only in terminal.html.")} actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> {" "}{translateUi("Create POS")}</Button>} />
      <Card><CardHeader><CardTitle>{translateUi("Shared production capacity")}</CardTitle><CardDescription>{translateUi("One production capacity shared by cashier POS terminals and SheAnswers orders. Leave disabled for standard restaurants.")}</CardDescription></CardHeader><CardContent className="space-y-3"><label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={productionSettings.enabled === true} onChange={(e) => saveProductionSettings({ enabled: e.target.checked })} />{translateUi("Enable shared production scheduling")}</label>{productionSettings.enabled === true && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs">{translateUi("Destination") }<input value={productionSettings.destinationKey ?? 'default'} onChange={(e) => saveProductionSettings({ destinationKey: e.target.value })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("Minutes per slot") }<input type="number" min="5" value={productionSettings.intervalMinutes ?? 15} onChange={(e) => saveProductionSettings({ intervalMinutes: Math.max(5, Number(e.target.value) || 15) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("Capacity per slot") }<input type="number" min="0.01" step="0.25" value={productionSettings.capacityPerSlot ?? 5} onChange={(e) => saveProductionSettings({ capacityPerSlot: Math.max(0.01, Number(e.target.value) || 5) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("Start time") }<input type="time" value={productionSettings.startTime ?? '09:00'} onChange={(e) => saveProductionSettings({ startTime: e.target.value })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("End time") }<input type="time" value={productionSettings.endTime ?? '23:00'} onChange={(e) => saveProductionSettings({ endTime: e.target.value })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("Preparation minutes") }<input type="number" min="0" value={productionSettings.preparationMinutes ?? 0} onChange={(e) => saveProductionSettings({ preparationMinutes: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">{translateUi("Packaging minutes") }<input type="number" min="0" value={productionSettings.packagingMinutes ?? 0} onChange={(e) => saveProductionSettings({ packagingMinutes: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="flex items-center gap-3 text-xs"><input type="checkbox" checked={productionSettings.allowOverbooking === true} onChange={(e) => saveProductionSettings({ allowOverbooking: e.target.checked })} />{translateUi("Allow overbooking")}</label></div>}</CardContent></Card>
      <Card><CardHeader><CardTitle>{translateUi("SheAnswers destination POS")}</CardTitle><CardDescription>{translateUi("Choose exactly one slot-driven POS to receive orders taken by the SheAnswers voice agent. Other POS terminals will not show those orders.")}</CardDescription></CardHeader><CardContent><div className="flex flex-wrap items-center gap-3"><select value={restaurantQuery.data?.data?.[0]?.sheAnswersTargetPosDeviceId ?? ''} onChange={(event) => { const restaurant = restaurantQuery.data?.data?.[0]; if (restaurant) updateRestaurant.mutate({ documentId: restaurant.documentId, sheAnswersTargetPosDeviceId: event.target.value || null }) }} disabled={updateRestaurant.isPending} className="min-w-72 rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="">{translateUi("No dedicated POS selected")}</option>{devices.filter((device) => device.posType === 'slot_driven' && device.status !== 'deleted').map((device) => <option key={device.documentId} value={device.documentId}>{device.deviceName}{device.status !== 'active' ? ` · ${device.status}` : ''}</option>)}</select>{restaurantQuery.data?.data?.[0]?.sheAnswersTargetPosDeviceId && <Badge variant="green">{translateUi("One destination active")}</Badge>}</div><p className="mt-2 text-xs text-[var(--color-text-muted)]">{translateUi("SheAnswers orders are still stored at restaurant level, but their production allocations are routed only to the selected POS.")}</p></CardContent></Card>
      <div className="flex gap-1 border-b border-[var(--color-border-subtle)] pb-3">
        <Button variant={tab === 'systems' && !showTrash ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('systems'); setShowTrash(false) }}><MonitorSmartphone className="h-4 w-4" /> {" "}{translateUi("POS systems")}</Button>
        <Button variant={tab === 'reports' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('reports')}><BarChart3 className="h-4 w-4" /> {" "}{translateUi("History, analytics & expenses")}</Button>
        <Button variant={showTrash && tab === 'systems' ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('systems'); setShowTrash((value) => !value) }}><Trash2 className="h-4 w-4" /> {" "}{translateUi("Trash")}{trashCount ? ` (${trashCount})` : ''}</Button>
      </div>
      {scannedCode.length === 6 && !linkingId && <div className="rounded-[var(--radius-md)] border border-[var(--color-accent-amber)]/40 bg-[var(--color-accent-amber-dim)] px-4 py-3 text-sm">{translateUi("Terminal QR scanned. Choose")}{" "}<strong>{translateUi("Link device")}</strong> {" "}{translateUi("on the POS system you want to assign; code")}{" "}<span className="font-mono font-bold">{scannedCode}</span> {" "}{translateUi("is ready.")}</div>}

      {creating && <Card><CardHeader><CardTitle>{translateUi("Create an unlinked POS")}</CardTitle><CardDescription>{translateUi("You can link it now or later using the code or QR shown on terminal.html.")}</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid gap-3 md:grid-cols-[1fr_220px_200px]"><input value={draft.deviceName} onChange={(e) => setDraft((d) => ({ ...d, deviceName: e.target.value }))} placeholder={translateUi("POS name, e.g. Terrace")} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><select value={draft.posType} onChange={(e) => setDraft((d) => ({ ...d, posType: e.target.value }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="standalone">{translateUi("Standalone counter")}</option><option value="integrated">{translateUi("With tables")}</option><option value="hybrid">{translateUi("Hybrid")}</option><option value="slot_driven">{translateUi("Slot driven")}</option><option value="order_receiver">{translateUi("Order receiver")}</option></select><input value={draft.station} onChange={(e) => setDraft((d) => ({ ...d, station: e.target.value }))} placeholder={translateUi("Station")} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /></div>{draft.posType === 'order_receiver' && <p className="text-sm text-[var(--color-text-secondary)]">{translateUi("Dedicated order screen for pickup and delivery. No counter sales, tables, or slot schedule.")}</p>}{draft.posType === 'slot_driven' && <SlotSettingsEditor value={draft.slotSettings} onChange={(slotSettings) => setDraft((current) => ({ ...current, slotSettings }))} menuItems={menuItems} />}<div className="flex gap-2"><Button disabled={!draft.deviceName.trim()} loading={createPOS.isPending} onClick={create}>{translateUi("Create")}</Button><Button variant="secondary" onClick={() => setCreating(false)}>{translateUi("Cancel")}</Button></div></CardContent></Card>}

      {tab === 'systems' ? <Card><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{showTrash ? translateUi("Deleted POS systems") : translateUi("Restaurant POS systems")}</CardTitle><CardDescription>{showTrash ? translateUi("Restore a POS to its previous state. Its configuration and history are preserved.") : translateUi("Unlinked POS systems retain their configuration; linking only assigns a physical device.")}</CardDescription></div><Button variant="secondary" size="sm" onClick={() => void devicesQuery.refetch()} loading={devicesQuery.isFetching}><Activity className="h-4 w-4" /> {" "}{translateUi("Refresh")}</Button></div></CardHeader><CardContent>
        {devicesQuery.isLoading ? <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">{translateUi("Loading POS systems…")}</p> : devices.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-12 text-center"><MonitorSmartphone className="mx-auto h-9 w-9 text-[var(--color-text-muted)]" /><p className="mt-3 font-semibold">{showTrash ? translateUi("Trash is empty") : translateUi("No POS systems yet")}</p>{!showTrash && <Button className="mt-4" onClick={() => setCreating(true)}>{translateUi("Create your first POS")}</Button>}</div>
        ) : <div className="grid gap-3">{devices.map((device) => (
          <div key={device.documentId} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{device.deviceName}</p><Badge variant={device.status === 'active' ? 'green' : 'default'}>{device.status === 'unlinked' ? translateUi("Not linked") : device.status}</Badge>{device.sequencePrefix && <Badge>{device.sequencePrefix} {" "}{translateUi("sequence")}</Badge>}</div><p className="mt-1 text-xs text-[var(--color-text-muted)]">{typeLabel(device.posType)} · {device.station || translateUi("No station")}{device.deviceId ? translateUi(" · {{value0}} device", { value0: device.platform }) : ''} · {device.deletedAt ? translateUi("deleted {{value0}}", { value0: formatRelative(device.deletedAt) }) : translateUi("last seen {{value0}}", { value0: device.lastSeenAt ? formatRelative(device.lastSeenAt) : translateUi("never") })}</p></div>
              {showTrash ? (
                <Button size="sm" loading={restorePOS.isPending && restorePOS.variables === device.documentId} onClick={() => restorePOS.mutate(device.documentId, { onSuccess: () => toast.success(translateUi("{{value0}} restored", { value0: device.deviceName })), onError: (error) => toast.error(error.message) })}><RotateCcw className="h-4 w-4" /> {" "}{translateUi("Restore")}</Button>
              ) : <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setTab('reports')}><History className="h-4 w-4" /> {" "}{translateUi("Activity")}</Button>
                <Button variant="secondary" size="sm" onClick={() => setAccessDevice(device)}><KeyRound className="h-4 w-4" /> {" "}{translateUi("Cashier access")}</Button>
                {device.posType === 'slot_driven' && <Button variant="secondary" size="sm" onClick={() => editSlots(device)}><Clock3 className="h-4 w-4" /> {" "}{translateUi("Slot schedule")}</Button>}
                {device.status === 'unlinked' ? <Button size="sm" onClick={() => { setLinkingId(device.documentId); setPairingCode(scannedCode) }}><Link2 className="h-4 w-4" /> {" "}{translateUi("Link device")}</Button> : <><Button variant="secondary" size="sm" loading={setStatus.isPending && setStatus.variables?.documentId === device.documentId} onClick={() => setStatus.mutate({ documentId: device.documentId, status: device.status === 'active' ? 'disabled' : 'active' })}>{device.status === 'active' ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}{device.status === 'active' ? translateUi("Disable") : translateUi("Enable")}</Button><Button variant="secondary" size="sm" loading={unlinkPOS.isPending && unlinkPOS.variables === device.documentId} onClick={() => { if (window.confirm(translateUi("Unlink the physical device from {{value0}}? Its POS history will be kept.", { value0: device.deviceName }))) unlinkPOS.mutate(device.documentId) }}><Unlink className="h-4 w-4" /> {" "}{translateUi("Unlink")}</Button></>}
                <Button variant="secondary" size="sm" loading={trashPOS.isPending && trashPOS.variables === device.documentId} onClick={() => { if (window.confirm(translateUi("Move {{value0}} to trash? Its history and configuration will be preserved.", { value0: device.deviceName }))) trashPOS.mutate(device.documentId, { onSuccess: () => toast.success(translateUi("{{value0}} moved to trash", { value0: device.deviceName })), onError: (error) => toast.error(error.message) }) }}><Trash2 className="h-4 w-4" /> {" "}{translateUi("Delete")}</Button>
              </div>}
            </div>
            {!showTrash && linkingId === device.documentId && <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] pt-4"><input autoFocus value={pairingCode} onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder={translateUi("6-digit terminal code")} className="min-w-60 rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 font-mono tracking-[0.2em]" /><Button loading={linkPOS.isPending} onClick={() => link(device.documentId)}>{translateUi("Link")}</Button><Button variant="secondary" onClick={() => setLinkingId('')}>{translateUi("Cancel")}</Button><p className="w-full text-xs text-[var(--color-text-muted)]">{translateUi("Enter the one-time terminal code here, or scan the terminal QR to open this page with the code prefilled.")}</p></div>}
            {!showTrash && device.posType === 'order_receiver' && <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-4"><p className="text-sm font-semibold">{translateUi("Sunmi NT311 Cloud Printer")}</p><p className="mt-1 text-xs text-[var(--color-text-muted)]">{translateUi("Link the printer serial number to this order receiver. This does not change V2s devices.")}</p><div className="mt-2 flex flex-wrap gap-2"><input value={printerDrafts[device.documentId] ?? device.printerConfig?.serialNumber ?? ''} onChange={(e) => setPrinterDrafts((current) => ({ ...current, [device.documentId]: e.target.value.toUpperCase() }))} placeholder={translateUi("Printer serial number")} className="min-w-72 rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 font-mono" /><Button loading={updatePrinterConfig.isPending && updatePrinterConfig.variables?.documentId === device.documentId} onClick={() => updatePrinterConfig.mutate({ documentId: device.documentId, serialNumber: printerDrafts[device.documentId] ?? device.printerConfig?.serialNumber ?? '' }, { onSuccess: () => toast.success(translateUi("NT311 printer linked")), onError: (error) => toast.error(error.message) })}>{translateUi("Link printer")}</Button>{device.printerConfig && <Button variant="secondary" onClick={() => updatePrinterConfig.mutate({ documentId: device.documentId, serialNumber: '' }, { onSuccess: () => toast.success(translateUi("Printer unlinked")), onError: (error) => toast.error(error.message) })}>{translateUi("Unlink")}</Button>}</div></div>}
            {!showTrash && editingSlotsId === device.documentId && <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-4"><SlotSettingsEditor value={slotDraft} onChange={setSlotDraft} menuItems={menuItems} /><div className="mt-3 flex gap-2"><Button loading={updateSlotSettings.isPending} disabled={!slotDraft.startTime || !slotDraft.endTime || slotDraft.defaultCapacity <= 0} onClick={() => saveSlots(device)}>{translateUi("Save slot schedule")}</Button><Button variant="secondary" onClick={() => setEditingSlotsId('')}>{translateUi("Cancel")}</Button></div></div>}
          </div>
        ))}</div>}
      </CardContent></Card> : <div className="min-h-[65dvh]"><POSReportsView /></div>}
      {accessDevice && <POSAccessEditor device={accessDevice} open onClose={() => setAccessDevice(null)} />}
    </div>
  )
}
