import { useState } from 'react'
import { Activity, BarChart3, Clock3, History, KeyRound, Link2, MonitorSmartphone, Plus, Power, PowerOff, RotateCcw, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { POSReportsView } from '@/components/pos/POSReportsView'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { useCreatePOSDevice, useLinkPOSDevice, usePOSDevices, useRestorePOSDevice, useRevokePOSDevice, useSetPOSDeviceStatus, useTrashPOSDevice, useUpdatePOSSlotSettings } from '@/lib/queries/usePOSDevices'
import { formatRelative } from '@/lib/utils/date'
import { POSAccessEditor } from '@/components/pos/POSAccessEditor'
import type { POSDevice } from '@/lib/queries/usePOSDevices'
import { useMenuItems } from '@/lib/queries/usePOS'
import type { MenuItem } from '@/lib/types/pos'

type PortalTab = 'systems' | 'reports'
const typeLabel = (type: string) => type === 'standalone' ? 'Standalone counter' : type === 'integrated' ? 'With tables' : type === 'slot_driven' ? 'Slot driven' : 'Hybrid'
type SlotSettings = NonNullable<POSDevice['slotSettings']>
const defaultSlotSettings = (): SlotSettings => ({ intervalMinutes: 60, defaultCapacity: 10, startTime: '09:00', endTime: '23:00', allowOverbooking: false, capacityMode: 'orders', capacityUnitLabel: 'pizzas', defaultItemWeight: 0, itemWeights: {}, variantWeights: {} })

function SlotSettingsEditor({ value, onChange, menuItems }: { value: SlotSettings; onChange: (value: SlotSettings) => void; menuItems: MenuItem[] }) {
  const setWeight = (kind: 'itemWeights' | 'variantWeights', key: string, raw: string) => {
    const weights = { ...(value[kind] ?? {}) }
    if (raw === '') delete weights[key]
    else weights[key] = Math.max(0, Number(raw) || 0)
    onChange({ ...value, [kind]: weights })
  }
  return <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3">
    <div className="grid gap-3 sm:grid-cols-4"><label className="text-xs">Slot length<select value={value.intervalMinutes} onChange={(e) => onChange({ ...value, intervalMinutes: Number(e.target.value) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2"><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">1 hour</option><option value="90">90 min</option><option value="120">2 hours</option></select></label><label className="text-xs">Capacity per slot<input type="number" min="0.01" step="0.25" value={value.defaultCapacity} onChange={(e) => onChange({ ...value, defaultCapacity: Number(e.target.value) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">First slot<input type="time" value={value.startTime} onChange={(e) => onChange({ ...value, startTime: e.target.value })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">Last slot ends<input type="time" value={value.endTime} onChange={(e) => onChange({ ...value, endTime: e.target.value })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label></div>
    <div className="grid gap-3 sm:grid-cols-3"><label className="text-xs">Capacity counts<select value={value.capacityMode ?? 'orders'} onChange={(e) => onChange({ ...value, capacityMode: e.target.value as SlotSettings['capacityMode'] })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2"><option value="orders">Orders</option><option value="weighted_items">Weighted menu items</option></select></label>{value.capacityMode === 'weighted_items' && <><label className="text-xs">Unit name<input value={value.capacityUnitLabel ?? ''} onChange={(e) => onChange({ ...value, capacityUnitLabel: e.target.value })} placeholder="pizzas, trays, oven spaces" className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label><label className="text-xs">Default item weight<input type="number" min="0" step="0.25" value={value.defaultItemWeight ?? 0} onChange={(e) => onChange({ ...value, defaultItemWeight: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 w-full rounded border bg-[var(--color-bg-elevated)] p-2" /></label></>}</div>
    {value.capacityMode === 'weighted_items' && <div><p className="text-xs font-bold uppercase tracking-wide text-[var(--color-text-muted)]">Product and size weights</p><p className="mb-2 text-xs text-[var(--color-text-muted)]">Blank uses the default weight. Use 0 for products that do not consume capacity.</p><div className="max-h-72 space-y-2 overflow-y-auto pr-1">{menuItems.map((item) => <div key={item.documentId} className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-2"><div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.name}</span><input aria-label={`${item.name} capacity weight`} type="number" min="0" step="0.25" value={value.itemWeights?.[item.documentId] ?? ''} onChange={(e) => setWeight('itemWeights', item.documentId, e.target.value)} placeholder={String(value.defaultItemWeight ?? 0)} className="w-24 rounded border bg-[var(--color-bg-elevated)] px-2 py-1 text-right" /></div>{(item.variants ?? []).length > 0 && <div className="mt-2 space-y-1 border-l-2 border-amber-400/30 pl-3">{item.variants.map((variant) => <label key={variant.documentId} className="flex items-center gap-3 text-xs"><span className="min-w-0 flex-1 truncate">{variant.name}</span><input aria-label={`${item.name} ${variant.name} capacity weight`} type="number" min="0" step="0.25" value={value.variantWeights?.[variant.documentId] ?? ''} onChange={(e) => setWeight('variantWeights', variant.documentId, e.target.value)} placeholder={String(value.itemWeights?.[item.documentId] ?? value.defaultItemWeight ?? 0)} className="w-24 rounded border bg-[var(--color-bg-elevated)] px-2 py-1 text-right" /></label>)}</div>}</div>)}</div></div>}
  </div>
}

export default function POSManagementPage() {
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
  const createPOS = useCreatePOSDevice()
  const linkPOS = useLinkPOSDevice()
  const unlinkPOS = useRevokePOSDevice()
  const setStatus = useSetPOSDeviceStatus()
  const trashPOS = useTrashPOSDevice()
  const restorePOS = useRestorePOSDevice()
  const updateSlotSettings = useUpdatePOSSlotSettings()
  const allDevices = devicesQuery.data?.data ?? []
  const devices = allDevices.filter((device) => showTrash ? device.status === 'deleted' : device.status !== 'deleted')
  const trashCount = allDevices.filter((device) => device.status === 'deleted').length

  const create = () => createPOS.mutate(draft, {
    onSuccess: (response) => {
      toast.success(`${response.data.deviceName} created and ready to link`)
      setCreating(false)
      setDraft(emptyDraft())
    },
    onError: (error) => toast.error(error.message),
  })

  const link = (documentId: string) => {
    const code = pairingCode.replace(/\D/g, '')
    if (code.length !== 6) return toast.error('Enter the six-digit code shown on terminal.html.')
    linkPOS.mutate({ documentId, code }, {
      onSuccess: () => { toast.success('Physical device linked successfully'); setLinkingId(''); setPairingCode('') },
      onError: (error) => toast.error(error.message),
    })
  }

  const editSlots = (device: POSDevice) => {
    setEditingSlotsId(device.documentId)
    setSlotDraft({ ...defaultSlotSettings(), ...(device.slotSettings ?? {}) })
  }

  const saveSlots = (device: POSDevice) => updateSlotSettings.mutate({ documentId: device.documentId, slotSettings: slotDraft }, {
    onSuccess: () => { toast.success(`${device.deviceName} slot schedule updated`); setEditingSlotsId('') },
    onError: (error) => toast.error(error.message),
  })

  return (
    <div className="space-y-5">
      <PageHeader title="POS management" description="Create POS systems first, then assign each one to a physical terminal. Sales are handled only in terminal.html." actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Create POS</Button>} />
      <div className="flex gap-1 border-b border-[var(--color-border-subtle)] pb-3">
        <Button variant={tab === 'systems' && !showTrash ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('systems'); setShowTrash(false) }}><MonitorSmartphone className="h-4 w-4" /> POS systems</Button>
        <Button variant={tab === 'reports' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('reports')}><BarChart3 className="h-4 w-4" /> History, analytics & expenses</Button>
        <Button variant={showTrash && tab === 'systems' ? 'primary' : 'secondary'} size="sm" onClick={() => { setTab('systems'); setShowTrash((value) => !value) }}><Trash2 className="h-4 w-4" /> Trash{trashCount ? ` (${trashCount})` : ''}</Button>
      </div>
      {scannedCode.length === 6 && !linkingId && <div className="rounded-[var(--radius-md)] border border-[var(--color-accent-amber)]/40 bg-[var(--color-accent-amber-dim)] px-4 py-3 text-sm">Terminal QR scanned. Choose <strong>Link device</strong> on the POS system you want to assign; code <span className="font-mono font-bold">{scannedCode}</span> is ready.</div>}

      {creating && <Card><CardHeader><CardTitle>Create an unlinked POS</CardTitle><CardDescription>You can link it now or later using the code or QR shown on terminal.html.</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid gap-3 md:grid-cols-[1fr_220px_200px]"><input value={draft.deviceName} onChange={(e) => setDraft((d) => ({ ...d, deviceName: e.target.value }))} placeholder="POS name, e.g. Terrace" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /><select value={draft.posType} onChange={(e) => setDraft((d) => ({ ...d, posType: e.target.value }))} className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2"><option value="standalone">Standalone counter</option><option value="integrated">With tables</option><option value="hybrid">Hybrid</option><option value="slot_driven">Slot driven</option></select><input value={draft.station} onChange={(e) => setDraft((d) => ({ ...d, station: e.target.value }))} placeholder="Station" className="rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2" /></div>{draft.posType === 'slot_driven' && <SlotSettingsEditor value={draft.slotSettings} onChange={(slotSettings) => setDraft((current) => ({ ...current, slotSettings }))} menuItems={menuItems} />}<div className="flex gap-2"><Button disabled={!draft.deviceName.trim()} loading={createPOS.isPending} onClick={create}>Create</Button><Button variant="secondary" onClick={() => setCreating(false)}>Cancel</Button></div></CardContent></Card>}

      {tab === 'systems' ? <Card><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{showTrash ? 'Deleted POS systems' : 'Restaurant POS systems'}</CardTitle><CardDescription>{showTrash ? 'Restore a POS to its previous state. Its configuration and history are preserved.' : 'Unlinked POS systems retain their configuration; linking only assigns a physical device.'}</CardDescription></div><Button variant="secondary" size="sm" onClick={() => void devicesQuery.refetch()} loading={devicesQuery.isFetching}><Activity className="h-4 w-4" /> Refresh</Button></div></CardHeader><CardContent>
        {devicesQuery.isLoading ? <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">Loading POS systems…</p> : devices.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-subtle)] py-12 text-center"><MonitorSmartphone className="mx-auto h-9 w-9 text-[var(--color-text-muted)]" /><p className="mt-3 font-semibold">{showTrash ? 'Trash is empty' : 'No POS systems yet'}</p>{!showTrash && <Button className="mt-4" onClick={() => setCreating(true)}>Create your first POS</Button>}</div>
        ) : <div className="grid gap-3">{devices.map((device) => (
          <div key={device.documentId} className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{device.deviceName}</p><Badge variant={device.status === 'active' ? 'green' : 'default'}>{device.status === 'unlinked' ? 'Not linked' : device.status}</Badge>{device.sequencePrefix && <Badge>{device.sequencePrefix} sequence</Badge>}</div><p className="mt-1 text-xs text-[var(--color-text-muted)]">{typeLabel(device.posType)} · {device.station || 'No station'}{device.deviceId ? ` · ${device.platform} device` : ''} · {device.deletedAt ? `deleted ${formatRelative(device.deletedAt)}` : `last seen ${device.lastSeenAt ? formatRelative(device.lastSeenAt) : 'never'}`}</p></div>
              {showTrash ? (
                <Button size="sm" loading={restorePOS.isPending && restorePOS.variables === device.documentId} onClick={() => restorePOS.mutate(device.documentId, { onSuccess: () => toast.success(`${device.deviceName} restored`), onError: (error) => toast.error(error.message) })}><RotateCcw className="h-4 w-4" /> Restore</Button>
              ) : <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setTab('reports')}><History className="h-4 w-4" /> Activity</Button>
                <Button variant="secondary" size="sm" onClick={() => setAccessDevice(device)}><KeyRound className="h-4 w-4" /> Cashier access</Button>
                {device.posType === 'slot_driven' && <Button variant="secondary" size="sm" onClick={() => editSlots(device)}><Clock3 className="h-4 w-4" /> Slot schedule</Button>}
                {device.status === 'unlinked' ? <Button size="sm" onClick={() => { setLinkingId(device.documentId); setPairingCode(scannedCode) }}><Link2 className="h-4 w-4" /> Link device</Button> : <><Button variant="secondary" size="sm" loading={setStatus.isPending && setStatus.variables?.documentId === device.documentId} onClick={() => setStatus.mutate({ documentId: device.documentId, status: device.status === 'active' ? 'disabled' : 'active' })}>{device.status === 'active' ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}{device.status === 'active' ? 'Disable' : 'Enable'}</Button><Button variant="secondary" size="sm" loading={unlinkPOS.isPending && unlinkPOS.variables === device.documentId} onClick={() => { if (window.confirm(`Unlink the physical device from ${device.deviceName}? Its POS history will be kept.`)) unlinkPOS.mutate(device.documentId) }}><Unlink className="h-4 w-4" /> Unlink</Button></>}
                <Button variant="secondary" size="sm" loading={trashPOS.isPending && trashPOS.variables === device.documentId} onClick={() => { if (window.confirm(`Move ${device.deviceName} to trash? Its history and configuration will be preserved.`)) trashPOS.mutate(device.documentId, { onSuccess: () => toast.success(`${device.deviceName} moved to trash`), onError: (error) => toast.error(error.message) }) }}><Trash2 className="h-4 w-4" /> Delete</Button>
              </div>}
            </div>
            {!showTrash && linkingId === device.documentId && <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] pt-4"><input autoFocus value={pairingCode} onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6-digit terminal code" className="min-w-60 rounded border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 font-mono tracking-[0.2em]" /><Button loading={linkPOS.isPending} onClick={() => link(device.documentId)}>Link</Button><Button variant="secondary" onClick={() => setLinkingId('')}>Cancel</Button><p className="w-full text-xs text-[var(--color-text-muted)]">Enter the one-time terminal code here, or scan the terminal QR to open this page with the code prefilled.</p></div>}
            {!showTrash && editingSlotsId === device.documentId && <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-4"><SlotSettingsEditor value={slotDraft} onChange={setSlotDraft} menuItems={menuItems} /><div className="mt-3 flex gap-2"><Button loading={updateSlotSettings.isPending} disabled={!slotDraft.startTime || !slotDraft.endTime || slotDraft.defaultCapacity <= 0} onClick={() => saveSlots(device)}>Save slot schedule</Button><Button variant="secondary" onClick={() => setEditingSlotsId('')}>Cancel</Button></div></div>}
          </div>
        ))}</div>}
      </CardContent></Card> : <div className="min-h-[65dvh]"><POSReportsView /></div>}
      {accessDevice && <POSAccessEditor device={accessDevice} open onClose={() => setAccessDevice(null)} />}
    </div>
  )
}
