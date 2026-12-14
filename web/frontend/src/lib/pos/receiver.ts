import { addMinutes } from 'date-fns'
import type { CustomerOrder } from '@/lib/types/customerOrder'
import type { POSOrder, BookingPreOrderItem } from '@/lib/types/pos'
import { translateUi as t } from '@/lib/uiTranslation'
import i18n from '@/lib/i18n'

export type ReceiverOrder = CustomerOrder & { receiverNumber: number; receiverTimezone?: string }
export function receiverLocalParts(instant: Date, timezone?: string) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instant).map(p => [p.type, p.value]))
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` }
}
function orderInstant(order: CustomerOrder) {
  const zone = (order as ReceiverOrder).receiverTimezone
  if (!zone) return new Date(`${order.date}T${order.time}`)
  const target = Date.parse(`${order.date}T${order.time}:00Z`)
  let candidate = target
  for (let i = 0; i < 3; i++) { const p = receiverLocalParts(new Date(candidate), zone); candidate += target - Date.parse(`${p.date}T${p.time}:00Z`) }
  return new Date(candidate)
}
export function scheduled(order: CustomerOrder) { return order.asap !== true && order.metadata?.asap !== true }
export function futureOrder(order: CustomerOrder, now: number, lead = 30) {
  return order.status === 'request' && scheduled(order) && orderInstant(order).getTime() > now + Math.max(0, Math.min(180, lead)) * 60000
}
export function readyAt(order: CustomerOrder) {
  if (typeof order.metadata?.receiverReadyAt === 'string') return new Date(order.metadata.receiverReadyAt)
  if (!scheduled(order) && order.status === 'request' && order.estimatedReadyMinutes != null) return addMinutes(new Date(order.createdAt), order.estimatedReadyMinutes)
  return orderInstant(order)
}
export function readyLabel(order: ReceiverOrder) {
  const p = receiverLocalParts(readyAt(order), order.receiverTimezone)
  return `${p.date} ${p.time}`
}
export function itemTotal(item: BookingPreOrderItem) {
  const base = Number(item.menuItem?.basePrice ?? 0) + Number(item.variant?.priceDelta ?? 0)
  const options = (item.selectedOptions ?? []).reduce<number>((sum, raw) => { const o = raw as any; return sum + Number(o.priceDelta ?? 0) * Math.max(1, Number(o.quantity) || 1) }, 0)
  return item.menuItem?.soldByWeight && item.weightGrams != null ? base * item.weightGrams / 1000 + options : (base + options) * Math.max(1, item.quantity)
}
export function formatMoney(value: unknown, currency = 'EUR') { return new Intl.NumberFormat(i18n.language, { style: 'currency', currency }).format(Number(value ?? 0)) }
export function nextOrderAction(order: CustomerOrder) {
  if (order.status === 'approved') return { status: order.fulfillmentMethod === 'delivery' ? 'in_delivery' as const : 'arrived' as const, label: order.fulfillmentMethod === 'delivery' ? 'Out for delivery' : 'Ready' }
  if (order.status === 'arrived') return { status: order.fulfillmentMethod === 'delivery' ? 'in_delivery' as const : 'left' as const, label: order.fulfillmentMethod === 'delivery' ? 'Out for delivery' : 'Collected' }
  if (order.status === 'in_delivery') return { status: 'left' as const, label: 'Delivered' }
  return null
}

// Adapt customer orders into the existing POS receipt contract, including extras,
// weight, discounts and delivery fee. No synthetic sale is persisted.
export function receiverReceipt(order: ReceiverOrder, includeReadyTime: boolean, kind: 'customer' | 'kitchen' = 'customer'): POSOrder {
  const notes = [order.guest?.name, order.guest?.phone, t(order.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Collection'), order.deliveryAddress,
    `${t('Requested time')}: ${order.date} ${order.time}`, includeReadyTime ? `${t('Ready at')}: ${readyLabel(order)}` : '', order.comment, order.note].filter(Boolean).join(' · ')
  const items = (order.preOrderItems ?? []).map(i => ({ ...i, unitPrice: itemTotal(i) / Math.max(1, i.quantity), taxRate: 0,
    modifiers: i.selectedOptions ?? null, seatNumber: null, status: 'sent' as const, sentToKitchenAt: order.updatedAt, servedAt: null }))
  const adjustments = [{ label: t('Delivery fee'), amount: Number(order.deliveryFee ?? 0) }, { label: t('Discount'), amount: -Number(order.discountAmount ?? 0) }]
  for (const [index, a] of adjustments.entries()) if (kind === 'customer' && a.amount) items.push({ ...items[0], id: -100 - index, documentId: `${order.documentId}:adjustment:${index}`, quantity: 1, weightGrams: null, unitPrice: a.amount, modifiers: null, notes: '', variant: null, menuItem: { ...items[0]?.menuItem, category: null, name: a.label, basePrice: a.amount } } as typeof items[number])
  return { id: order.id, documentId: order.documentId, bookosId: order.bookosId, status: 'paid', covers: null, notes,
    openedAt: order.createdAt, closedAt: null, orderNumber: order.receiverNumber, table: null, booking: null, orderItems: items,
    payments: order.paymentStatus === 'paid' ? [{ id: -1, documentId: order.documentId, bookosId: order.bookosId, amount: Number(order.total ?? 0), tenderType: 'card', gatewayRef: null, status: 'completed', tipAmount: 0, processedAt: order.createdAt }] : [] }
}

export function receiverReceiptText(order: ReceiverOrder, kind: 'kitchen' | 'customer', name: string, currency: string, includeReadyTime: boolean) {
  return [name, t(kind === 'kitchen' ? 'KITCHEN' : 'Customer receipt'), `${t('Order #')}${order.receiverNumber}`,
    order.guest?.name, order.guest?.phone, t(order.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Collection'), order.deliveryAddress,
    `${t('Requested time')}: ${order.date} ${order.time}`, includeReadyTime ? `${t('Ready at')}: ${readyLabel(order)}` : '',
    '--------------------------------', ...(order.preOrderItems ?? []).flatMap(i => [
      `${i.quantity} × ${i.menuItem?.name ?? t('Item')}${i.variant?.name ? ` (${i.variant.name})` : ''}${i.weightGrams ? ` ${i.weightGrams}g` : ''}${kind === 'customer' ? `  ${formatMoney(itemTotal(i), currency)}` : ''}`,
      ...(i.selectedOptions ?? []).map((raw: any) => `  + ${raw.quantity ?? 1} × ${raw.name ?? ''}${raw.notes ? ` (${raw.notes})` : ''}`), i.notes ? `  ${i.notes}` : '',
    ]), order.comment, order.note,
    ...(kind === 'customer' ? [`${t('Delivery fee')}: ${formatMoney(order.deliveryFee, currency)}`, `${t('Discount')}: ${formatMoney(order.discountAmount, currency)}`, `${t('Total')}: ${formatMoney(order.total ?? order.subtotal, currency)}`, t(order.paymentStatus === 'paid' ? 'Paid' : 'Not paid')] : []),
  ].filter(Boolean).join('\n')
}
