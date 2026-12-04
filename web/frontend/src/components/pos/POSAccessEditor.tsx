import { useMemo, useState } from 'react'
import { Plus, Printer, Save, Trash2, Wifi } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useRemotePrintPOSExpenses, useUpdatePOSAccess, type POSDevice } from '@/lib/queries/usePOSDevices'
import { toast } from 'sonner'

const GROUPS = [
  ['Orders', [['orders.create','Create orders'],['orders.edit','Edit open orders'],['orders.send_kitchen','Send to kitchen'],['orders.pay','Take payments'],['orders.void','Void orders'],['paid_orders.edit','Edit paid orders'],['payments.refund','Issue refunds']]],
  ['Information', [['history.view','View order history'],['analytics.view','View analytics'],['revenue.view','View revenue and totals'],['expenses.view','View expenses']]],
  ['Operations', [['expenses.create','Create expenses'],['expenses.manage','Edit and delete expenses'],['receipts.reprint','Reprint receipts'],['printer.configure','Configure printers'],['print_queue.manage','Manage or clear print queue'],['day.manage','Start, close or reopen the day'],['drawer.manage','Manage cash drawer'],['menu.manage','Change menu'],['slots.manage','Change slot settings']]],
] as const

type StaffDraft = { id: string; name: string; role: string; enabled: boolean; code?: string; badgeId?: string; hasCode?: boolean; hasBadge?: boolean }

export function POSAccessEditor({ device, open, onClose }: { device: POSDevice; open: boolean; onClose: () => void }) {
  const initialPermissions = useMemo(() => {
    const values = device.cashierPermissions ?? GROUPS.flatMap(([, entries]) => entries.map(([key]) => key))
    return device.cashierAccessVersion !== 2 && values.includes('expenses.manage') && !values.includes('expenses.create') ? [...values, 'expenses.create'] : values
  }, [device])
  const [permissions, setPermissions] = useState<string[]>(initialPermissions)
  const [visibleOrderLimit, setVisibleOrderLimit] = useState(device.visibleOrderLimit ?? 50)
  const [trackCovers, setTrackCovers] = useState(device.trackCovers !== false)
  const [staff, setStaff] = useState<StaffDraft[]>(() => (device.staffAccess ?? []).map((entry) => ({ ...entry })))
  const save = useUpdatePOSAccess()
  const remotePrint = useRemotePrintPOSExpenses()
  const toggle = (key: string) => setPermissions((values) => values.includes(key) ? values.filter((value) => value !== key) : [...values, key])
  const addStaff = () => setStaff((rows) => [...rows, { id: crypto.randomUUID(), name: '', role: 'waiter', enabled: true, code: '' }])

  return <Modal open={open} onClose={onClose} title={`${device.deviceName} · cashier access`} size="xl">
    <div className="space-y-6">
      <section><h3 className="font-bold">Allowed cashier actions</h3><p className="mt-1 text-xs text-[var(--color-text-muted)]">Unchecked features are hidden on this terminal and rejected by the backend.</p><div className="mt-3 grid gap-4 lg:grid-cols-3">{GROUPS.map(([group, entries]) => <div key={group} className="rounded-xl border border-[var(--color-border-subtle)] p-3"><b className="text-sm">{group}</b><div className="mt-2 space-y-2">{entries.map(([key,label]) => <label key={key} className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={permissions.includes(key)} onChange={() => toggle(key)} />{label}</label>)}</div></div>)}</div></section>
      <section className="rounded-xl border border-[var(--color-border-subtle)] p-4"><h3 className="font-bold">Order visibility</h3><p className="mt-1 text-xs text-[var(--color-text-muted)]">This terminal can view and act on only its most recent orders.</p><label className="mt-3 flex max-w-sm items-center gap-3 text-sm"><span>Show last</span><input type="number" min={1} max={1000} value={visibleOrderLimit} onChange={(event) => setVisibleOrderLimit(Math.min(1000, Math.max(1, Number(event.target.value) || 1)))} className="w-24 rounded border bg-[var(--color-bg-elevated)] px-3 py-2"/><span>orders</span></label></section>
      <section className="rounded-xl border border-[var(--color-border-subtle)] p-4"><label className="flex cursor-pointer items-center justify-between gap-4"><span><span className="block font-bold">Track covers</span><span className="mt-1 block text-xs text-[var(--color-text-muted)]">Ask for and store the number of guests on orders created by this POS.</span></span><input type="checkbox" checked={trackCovers} onChange={(event) => setTrackCovers(event.target.checked)} className="h-5 w-5 accent-[var(--color-accent-amber)]"/></label></section>
      <section><div className="flex items-center justify-between"><div><h3 className="font-bold">Waiters and staff codes</h3><p className="mt-1 text-xs text-[var(--color-text-muted)]">Codes work now. Badge IDs are stored for future NFC-reader support; no NFC hardware access is enabled yet.</p></div><Button variant="secondary" size="sm" onClick={addStaff}><Plus className="h-4 w-4"/> Add staff</Button></div><div className="mt-3 space-y-2">{staff.map((entry, index) => <div key={entry.id} className="grid gap-2 rounded-xl border border-[var(--color-border-subtle)] p-3 md:grid-cols-[1fr_140px_150px_180px_auto]"><input placeholder="Staff name" value={entry.name} onChange={(e) => setStaff((rows) => rows.map((row,i) => i === index ? {...row,name:e.target.value}:row))} className="rounded border bg-[var(--color-bg-elevated)] px-3 py-2"/><select value={entry.role} onChange={(e) => setStaff((rows) => rows.map((row,i) => i === index ? {...row,role:e.target.value}:row))} className="rounded border bg-[var(--color-bg-elevated)] px-2"><option value="waiter">Waiter</option><option value="cashier">Cashier</option><option value="manager">Manager</option></select><input inputMode="numeric" placeholder={entry.hasCode ? 'Code saved · replace' : 'Numeric code'} value={entry.code ?? ''} onChange={(e) => setStaff((rows) => rows.map((row,i) => i === index ? {...row,code:e.target.value.replace(/\D/g,'').slice(0,12)}:row))} className="rounded border bg-[var(--color-bg-elevated)] px-3 py-2"/><input placeholder={entry.hasBadge ? 'Badge saved · replace' : 'Future NFC badge ID'} value={entry.badgeId ?? ''} onChange={(e) => setStaff((rows) => rows.map((row,i) => i === index ? {...row,badgeId:e.target.value}:row))} className="rounded border bg-[var(--color-bg-elevated)] px-3 py-2"/><Button variant="secondary" size="sm" onClick={() => setStaff((rows) => rows.filter((_,i) => i !== index))}><Trash2 className="h-4 w-4"/></Button></div>)}</div></section>
      <section className="rounded-xl border border-[var(--color-border-subtle)] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-bold"><Printer className="h-4 w-4"/> Remote terminal action</h3><p className="mt-1 text-xs text-[var(--color-text-muted)]">Queue today's expense list on this POS. Its business day must be open; the command stays pending until printing succeeds.</p></div><Button variant="secondary" loading={remotePrint.isPending} disabled={device.status !== 'active'} onClick={() => remotePrint.mutate(device.documentId,{onSuccess:(response:any)=>toast.success(`Expense print queued (${response.data?.expenseCount ?? 0} expenses)`),onError:(error)=>toast.error(error.message)})}><Wifi className="h-4 w-4"/> Print expenses remotely</Button></div></section>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate({ documentId: device.documentId, permissions, visibleOrderLimit, trackCovers, staff: staff.map(({hasCode:_,hasBadge:__,...entry})=>entry) },{onSuccess:()=>{toast.success('Cashier access updated');onClose()},onError:(error)=>toast.error(error.message)})}><Save className="h-4 w-4"/> Save access</Button></div>
    </div>
  </Modal>
}
