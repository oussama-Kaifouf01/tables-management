import { useState } from 'react'
import { addMinutes, format } from 'date-fns'
import { Phone, MapPin, Printer, Minus, Plus } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { DatePicker } from '@/components/ui/DatePicker'
import { TimePicker } from '@/components/ui/TimePicker'
import { Confirmation } from './ReceiverControls'
import { formatMoney, itemTotal, nextOrderAction, readyLabel, receiverLocalParts, scheduled, type ReceiverOrder } from '@/lib/pos/receiver'
import { useReceiverMutation } from '@/lib/queries/useOrderReceiver'
import { translateUi as t } from '@/lib/uiTranslation'

export function ReceiverOrderDetail({ order, currency, defaultMinutes, onClose, onAccepted, onPrint }: {
  order: ReceiverOrder; currency: string; defaultMinutes: number; onClose: () => void;
  onAccepted: (order: ReceiverOrder) => void; onPrint: (kind: 'kitchen' | 'customer') => void
}) {
  const mutation = useReceiverMutation()
  const [minutes, setMinutes] = useState(order.estimatedReadyMinutes ?? defaultMinutes)
  const [date, setDate] = useState(order.date)
  const [time, setTime] = useState(order.time)
  const [confirm, setConfirm] = useState<'canceled' | 'no_show' | null>(null)
  const isScheduled = scheduled(order)
  const action = nextOrderAction(order)
  const active = !['left', 'canceled', 'no_show'].includes(order.status)
  const change = async (status: ReceiverOrder['status']) => {
    const updated = await mutation.mutateAsync({ order, status, ...(status === 'approved' ? isScheduled ? { readyDate: date, readyTime: time } : { minutes } : {}) })
    if (status === 'approved') onAccepted(updated)
    onClose()
  }
  return <>
    <Modal open size="lg" title={`${t('Order #')}${order.receiverNumber} · ${order.guest?.name ?? t('Customer')}`} onClose={() => !mutation.isPending && onClose()}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm"><span className="rounded-lg bg-[var(--color-accent-amber-dim)] px-3 py-2 font-bold">{t(order.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Collection')}</span><span>{t(isScheduled ? 'Scheduled' : 'ASAP')} · {order.date} {order.time}</span><span className="ml-auto font-semibold">{t(order.paymentStatus === 'paid' ? 'Paid' : 'Not paid')}</span></div>
        <div className="flex flex-wrap gap-4 text-base">{order.guest?.phone && <a href={`tel:${order.guest.phone}`} className="inline-flex min-h-11 items-center gap-2 underline"><Phone size={18} />{order.guest.phone}</a>}{order.deliveryAddress && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.deliveryAddress)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 underline"><MapPin size={18} />{order.deliveryAddress}</a>}</div>
        <div className="divide-y divide-[var(--color-border-subtle)]">{(order.preOrderItems ?? []).map(i => <div key={i.documentId} className="py-3"><div className="flex justify-between gap-4 text-lg font-semibold"><span>{i.quantity} × {i.menuItem?.name ?? t('Item')}{i.variant && ` · ${i.variant.name}`}{i.weightGrams != null && ` (${i.weightGrams} g)`}</span><span>{formatMoney(itemTotal(i), currency)}</span></div>{(i.selectedOptions ?? []).map((raw: any, index) => <p key={index} className="mt-1 pl-6 text-base text-[var(--color-text-secondary)]">+ {raw.quantity ?? 1} × {raw.name}{raw.priceDelta ? ` · ${formatMoney(Number(raw.priceDelta) * Number(raw.quantity ?? 1), currency)}` : ''}{raw.notes ? ` — ${raw.notes}` : ''}</p>)}{i.notes && <p className="mt-2 rounded-lg bg-[var(--color-accent-amber-dim)] p-2">{i.notes}</p>}</div>)}</div>
        {(order.comment || order.note) && <div className="rounded-lg border border-[var(--color-accent-amber)] p-3"><b>{t('Notes')}</b><p className="whitespace-pre-wrap">{[order.comment, order.note].filter(Boolean).join('\n')}</p></div>}
        <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4">{Number(order.deliveryFee) > 0 && <div className="flex justify-between"><span>{t('Delivery fee')}</span><span>{formatMoney(order.deliveryFee, currency)}</span></div>}{Number(order.discountAmount) > 0 && <div className="flex justify-between"><span>{t('Discount')} {order.discountCode}</span><span>−{formatMoney(order.discountAmount, currency)}</span></div>}<div className="flex justify-between text-2xl font-bold"><span>{t('Total')}</span><span>{formatMoney(order.total ?? order.subtotal, currency)}</span></div></div>
        {order.status === 'request' ? <section className="space-y-3 rounded-xl bg-[var(--color-bg-elevated)] p-4"><h3 className="font-bold">{t('Set ready time')}</h3>{isScheduled ? <div className="grid grid-cols-2 gap-3"><DatePicker label={t('Date')} value={date} onChange={setDate} /><TimePicker label={t('Time')} value={time} onChange={setTime} minuteStep={5} /></div> : <><div className="flex items-center justify-center gap-5"><Button size="lg" variant="secondary" aria-label={t('Less time')} onClick={() => setMinutes(v => Math.max(1, v - 1))}><Minus /></Button><span className="min-w-28 text-center text-3xl font-bold tabular-nums">{minutes} <small className="text-base">{t('min')}</small></span><Button size="lg" variant="secondary" aria-label={t('More time')} onClick={() => setMinutes(v => Math.min(240, v + 1))}><Plus /></Button></div><div className="flex flex-wrap justify-center gap-2">{[10, 15, 20, 30, 45, 60].map(v => <Button key={v} size="lg" variant={minutes === v ? 'primary' : 'secondary'} onClick={() => setMinutes(v)}>{v}</Button>)}</div><p className="text-center text-sm">{t('Ready at')}: {receiverLocalParts(addMinutes(new Date(), minutes), order.receiverTimezone).time}</p></>}</section> : <p className="font-semibold">{t('Ready at')}: {readyLabel(order)}</p>}
        {mutation.error && <p role="alert" className="text-[var(--color-accent-red)]">{mutation.error.message}</p>}
        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] pt-4">
          {order.status === 'request' && <Button size="lg" className="flex-1" loading={mutation.isPending} onClick={() => void change('approved').catch(() => undefined)}>{t('Accept order')}</Button>}
          {action && <Button size="lg" className="flex-1" loading={mutation.isPending} onClick={() => void change(action.status).catch(() => undefined)}>{t(action.label)}</Button>}
          {active && <Button size="lg" variant="danger" disabled={mutation.isPending} onClick={() => setConfirm('canceled')}>{t(order.status === 'request' ? 'Decline' : 'Cancel order')}</Button>}
          {['approved', 'arrived'].includes(order.status) && <Button size="lg" variant="secondary" disabled={mutation.isPending} onClick={() => setConfirm('no_show')}>{t('No-show')}</Button>}
          <Button size="lg" variant="secondary" onClick={() => onPrint('kitchen')}><Printer size={18} />{t('Kitchen ticket')}</Button><Button size="lg" variant="secondary" onClick={() => onPrint('customer')}><Printer size={18} />{t('Customer receipt')}</Button>
        </div>
      </div>
    </Modal>
    {confirm && <Confirmation title={t('Are you sure?')} busy={mutation.isPending} onClose={() => setConfirm(null)} onConfirm={() => void change(confirm).catch(() => undefined)}>{t(confirm === 'canceled' ? 'This order will be canceled.' : 'This order will be marked as no-show.')}</Confirmation>}
  </>
}
