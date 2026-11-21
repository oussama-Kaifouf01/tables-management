import { useState, useEffect, useCallback } from 'react'
import { CheckCircle2, CreditCard, Banknote, Smartphone, Printer, Download } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMenuItems, usePOSOrder, useProcessPayment } from '@/lib/queries/usePOS'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { strapiPost } from '@/lib/strapi'
import { db } from '@/lib/db/database'
import { downloadReceiptHtml, printReceipt, printReceiptPair } from '@/lib/pos/receiptPrinter'
import { DEFAULT_POS_CURRENCY, formatPOSMoney, restaurantFromResponse } from '@/lib/pos/currency'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { POSVisualNumpadField } from './POSVisualInput'
import { toast } from 'sonner'
import type { TenderType, POSCheckoutTotals, POSOrder } from '@/lib/types/pos'

interface Props {
  open: boolean
  onClose: () => void
  orderDocumentId: string
}

type TenderOption = { type: TenderType; label: string; icon: React.ElementType }

const TENDERS: TenderOption[] = [
  { type: 'cash', label: 'Cash', icon: Banknote },
  { type: 'card', label: 'Card', icon: CreditCard },
  { type: 'digital_wallet', label: 'Wallet', icon: Smartphone },
]

interface PaidSummary {
  amountPaid: number
  tipAmount: number
  taxTotal: number
  change: number
  tenderType: string
  tableName: string
}

function findKitchenTicket(value: unknown): POSOrder | null {
  let current: any = value
  for (let depth = 0; depth < 6; depth += 1) {
    if (current?.kitchenTicket?.orderItems && current.kitchenTicket.openedAt) return current.kitchenTicket as POSOrder
    if (!current || typeof current !== 'object' || !('data' in current)) break
    current = current.data
  }
  return null
}

function localCheckoutTotals(order: POSOrder | null | undefined, currency: string): POSCheckoutTotals | null {
  if (!order) return null
  const items = order.orderItems?.filter((item) => item.status !== 'voided') ?? []
  const subtotal = items.reduce((sum, item) => sum + Number(item.unitPrice) * Number(item.quantity), 0)
  const completed = order.payments?.filter((payment) => payment.status === 'completed') ?? []
  const totalPaid = completed.reduce((sum, payment) => sum + Number(payment.amount), 0)
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    subtotal: round(subtotal),
    taxTotal: 0,
    tipTotal: 0,
    totalPaid: round(totalPaid),
    balance: round(Math.max(0, subtotal - totalPaid)),
    currency,
  }
}

export function POSCheckoutModal({ open, onClose, orderDocumentId }: Props) {
  const { data: orderResp } = usePOSOrder(orderDocumentId)
  const order = (orderResp as any)?.data as POSOrder | null | undefined
  const { data: menuResp } = useMenuItems()
  const menuItems = (menuResp as any)?.data ?? []
  const menuById = new Map(menuItems.map((item: any) => [item.documentId, item]))
  const isUnsyncedOrder = !!orderDocumentId?.startsWith('temp-')
  const { data: restaurantResp } = useMyRestaurant()
  const restaurant = restaurantFromResponse(restaurantResp)
  const restaurantCurrency = (restaurant?.currency?.trim() || DEFAULT_POS_CURRENCY).toUpperCase()
  const printerMethod = usePOSPrinterStore((s) => s.method)
  const receiptWidth = usePOSPrinterStore((s) => s.receiptWidth)
  const setLastPrinter = usePOSPrinterStore((s) => s.setLastPrinter)

  const [totals, setTotals] = useState<POSCheckoutTotals | null>(null)
  const [totalsLoading, setTotalsLoading] = useState(false)
  const [tender, setTender] = useState<TenderType>('cash')
  const [amount, setAmount] = useState('')
  const [paid, setPaid] = useState(false)
  const [paidSummary, setPaidSummary] = useState<PaidSummary | null>(null)
  const [printing, setPrinting] = useState(false)
  const displayCurrency = restaurantCurrency
  const money = useCallback(
    (amount: number, currency = displayCurrency) => formatPOSMoney(amount, currency),
    [displayCurrency],
  )

  const processPayment = useProcessPayment()
  const unweighedItems = (order?.orderItems ?? []).filter((item) => item.status !== 'voided' && item.weightIsEstimate === true)

  // Fetch server-computed totals on open; fall back to local computation when offline
  useEffect(() => {
    if (!open || !orderDocumentId) return
    const immediateTotals = localCheckoutTotals(order, restaurantCurrency)
    if (immediateTotals) {
      setTotals(immediateTotals)
      setAmount(immediateTotals.balance.toFixed(2))
    }
    setTotalsLoading(true)
    strapiPost<{ data: POSCheckoutTotals }>(`/api/pos/orders/${orderDocumentId}/checkout`, {})
      .then((res) => {
        const t = (res as any)?.data
        const currentLocal = localCheckoutTotals(order, restaurantCurrency)
        const serverIsCurrent = t && (!currentLocal || Math.abs(Number(t.subtotal) - currentLocal.subtotal) < 0.01)
        const nextTotals = serverIsCurrent ? t : currentLocal
        if (nextTotals) {
          setTotals(nextTotals)
          setAmount(nextTotals.balance.toFixed(2))
        }
      })
      .catch(async () => {
        // Offline fallback: compute totals from Dexie order data
        const storedOrder = await db.posOrders.get(orderDocumentId)
        if (!storedOrder) {
          toast.error('Order data unavailable offline')
          setTotalsLoading(false)
          return
        }
        const fallback = localCheckoutTotals(storedOrder, restaurantCurrency)
        if (!fallback) return
        setTotals(fallback)
        setAmount(fallback.balance.toFixed(2))
      })
      .finally(() => setTotalsLoading(false))
  }, [open, orderDocumentId, order, restaurantCurrency])

  // Reset on close
  useEffect(() => {
    if (!open) {
      setTotals(null)
      setAmount('')
      setPaid(false)
      setPaidSummary(null)
      setTender('cash')
    }
  }, [open])

  const balance = totals?.balance ?? 0
  const enteredAmount = parseFloat(amount) || 0

  const change = tender === 'cash' && enteredAmount > balance ? enteredAmount - balance : 0

  const handleProcess = async () => {
    if (enteredAmount <= 0) return
    if (isUnsyncedOrder && tender !== 'cash') {
      toast.error('Only cash can be recorded while this order is offline')
      return
    }
    // For cash: applied amount is min(entered, balance); change is the excess
    const appliedAmount = tender === 'cash' ? Math.min(enteredAmount, balance) : enteredAmount
    const changeGiven   = tender === 'cash' ? Math.max(0, enteredAmount - balance) : 0
    // Capture summary before the call so success screen is accurate
    const summary: PaidSummary = {
      amountPaid: appliedAmount,
      tipAmount: 0,
      taxTotal: 0,
      change:     changeGiven,
      tenderType: tender,
      tableName:  order?.table?.name ?? '',
    }

    await processPayment.mutateAsync({
      orderDocumentId,
      amount: appliedAmount,
      tenderType: tender,
      changeGiven: changeGiven > 0 ? changeGiven : undefined,
    })
    setPaidSummary(summary)
    if (order) await handleCheckoutPrint(order, summary).catch(() => undefined)
    onClose()
  }

  const handleLeaveUnpaid = async () => {
    if (order) await handleCheckoutPrint(order, null).catch(() => undefined)
    onClose()
  }

  const handlePrint = async (receiptOrder = order, summary = paidSummary) => {
    if (!receiptOrder) return
    try {
      setPrinting(true)
      const label = await printReceipt({
        order: receiptOrder,
        restaurant,
        payment: summary,
        width: receiptWidth,
        method: printerMethod,
      })
      setLastPrinter(label)
      toast.success('Receipt sent to printer')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Receipt print failed')
    } finally {
      setPrinting(false)
    }
  }

  const handleCheckoutPrint = async (receiptOrder: POSOrder, summary: PaidSummary | null) => {
    try {
      setPrinting(true)
      let kitchenOrder: POSOrder | null = null
      let shouldPrintKitchen = !receiptOrder.kitchenPrintConfirmedAt || Number(receiptOrder.kitchenPrintProtocolVersion) < 3
      if (receiptOrder.documentId.startsWith('temp-')) {
        kitchenOrder = receiptOrder
      } else {
        // Submission and physical printing are intentionally independent. A proxy
        // response shape must never decide whether the kitchen original exists.
        const submission = await strapiPost(`/api/pos/orders/${receiptOrder.documentId}/send-to-kitchen`, { issueKitchenTicket: false })
        kitchenOrder = findKitchenTicket(submission) ?? receiptOrder
      }
      const customerOrder = kitchenOrder ? {
        ...receiptOrder,
        orderItems: kitchenOrder.orderItems?.length ? kitchenOrder.orderItems : receiptOrder.orderItems,
        orderNumber: kitchenOrder.orderNumber ?? receiptOrder.orderNumber,
        orderNumberDate: kitchenOrder.orderNumberDate ?? receiptOrder.orderNumberDate,
      } : receiptOrder
      const customerPrint = { order: customerOrder, restaurant, payment: summary, width: receiptWidth, method: printerMethod, kind: 'customer' as const }
      const label = shouldPrintKitchen && kitchenOrder
        ? await printReceiptPair(
            { order: kitchenOrder, restaurant, width: receiptWidth, method: printerMethod, kind: 'kitchen' },
            customerPrint,
          )
        : await printReceipt(customerPrint)
      if (shouldPrintKitchen && kitchenOrder && receiptOrder.documentId.startsWith('temp-')) {
        const confirmedAt = new Date().toISOString()
        await db.posOrders.update(receiptOrder.documentId, { kitchenPrintedAt: confirmedAt, kitchenPrintConfirmedAt: confirmedAt, kitchenTicketSnapshot: kitchenOrder as any })
      } else if (shouldPrintKitchen && kitchenOrder) {
        await strapiPost(`/api/pos/orders/${receiptOrder.documentId}/send-to-kitchen`, { confirmKitchenPrinted: true, protocolVersion: 3 })
      }
      setLastPrinter(label)
      toast.success(shouldPrintKitchen ? 'Kitchen ticket and customer receipt printed' : 'Customer receipt printed')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ticket printing failed')
      throw err
    } finally {
      setPrinting(false)
    }
  }

  const handleDownload = () => {
    if (!order) return
    downloadReceiptHtml({
      order,
      restaurant,
      payment: paidSummary,
      width: receiptWidth,
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Checkout" size="lg">
      {paid && paidSummary ? (
        <div className="flex flex-col items-center py-8 gap-4 text-center">
          <CheckCircle2 className="h-16 w-16 text-[var(--color-accent-green)]" />
          <div>
            <p className="text-xl font-semibold text-[var(--color-text-primary)]">Order Paid</p>
            {paidSummary.tableName && (
              <p className="text-sm text-[var(--color-text-muted)] mt-1">
                Table {paidSummary.tableName} — {money(paidSummary.amountPaid)}
              </p>
            )}
            {paidSummary.change > 0 && (
              <p className="text-sm font-medium text-green-400 mt-1">Change: {money(paidSummary.change)}</p>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => handlePrint()} loading={printing} disabled={!order}>
              <Printer className="h-4 w-4" />
              Print receipt
            </Button>
            <Button variant="secondary" onClick={handleDownload} disabled={!order}>
              <Download className="h-4 w-4" />
              Download
            </Button>
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-6">
          {/* Bill summary */}
          <div className="flex-1 space-y-3">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">Order Summary</p>
            {!order ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} variant="text" />)}
              </div>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-2">
                {order.orderItems?.filter((item: any) => item.status !== 'voided').map((rawItem: any) => {
                  const item = { ...rawItem, menuItem: menuById.get(rawItem.menuItem?.documentId) ?? rawItem.menuItem }
                  return (
                  <div
                    key={item.documentId}
                    className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-3 py-2"
                  >
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{item.menuItem?.category?.name ?? 'Menu item'}</p>
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0 font-bold leading-5 text-[var(--color-text-primary)]">
                        {item.weightGrams != null
                          ? `${item.weightGrams % 1000 === 0 ? `${item.weightGrams / 1000} kg` : `${item.weightGrams} g`} `
                          : `${item.quantity}× `}{item.menuItem?.name}
                        {item.variant ? <span className="ml-1 text-xs text-[var(--color-text-muted)]">({item.variant.name})</span> : null}
                        {item.weightIsEstimate === true && <span className="ml-1 text-[10px] font-semibold uppercase text-amber-400">estimate</span>}
                      </div>
                      <span className="shrink-0 font-bold text-[var(--color-text-primary)]">{money(item.unitPrice * item.quantity)}</span>
                    </div>
                    {Array.isArray(item.modifiers) && item.modifiers.length > 0 && (
                      <div className="mt-2 space-y-1 border-l-2 border-amber-400/40 pl-3">
                        {item.modifiers.map((option: any, index: number) => {
                          const quantity = Math.max(1, Number(option.quantity) || 1)
                          return (
                            <div key={`${option.documentId ?? option.menuItemDocumentId ?? option.name}-${index}`} className="flex items-start gap-2 text-xs text-[var(--color-text-secondary)]">
                              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/70" />
                              <span className="min-w-0 flex-1 break-words">
                                {quantity > 1 ? `${quantity}× ` : ''}{option.group ? `${option.group}: ` : ''}{option.name}
                                {option.notes ? <span className="mt-0.5 block italic text-[var(--color-text-muted)]">{option.notes}</span> : null}
                              </span>
                              {Number(option.priceDelta ?? 0) !== 0 && <span className="shrink-0">+{money(Number(option.priceDelta) * quantity)}</span>}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  )
                })}
              </div>
            )}

            {unweighedItems.length > 0 && (
              <p className="rounded-[var(--radius-md)] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                Weigh {unweighedItems.map((item) => item.menuItem?.name).filter(Boolean).join(', ')} and confirm the actual grams in the order before taking payment.
              </p>
            )}

            {totalsLoading ? (
              <div className="space-y-1 pt-3 border-t border-[var(--color-border-subtle)]">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="text" />)}
              </div>
            ) : totals && (
              <div className="space-y-1 pt-3 border-t border-[var(--color-border-subtle)] text-sm">
                <div className="flex justify-between">
                  <span className="text-[var(--color-text-muted)]">Subtotal</span>
                  <span className="text-[var(--color-text-secondary)]">{money(totals.subtotal)}</span>
                </div>
                {totals.totalPaid > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--color-text-muted)]">Paid</span>
                    <span className="text-[var(--color-text-secondary)]">{money(totals.totalPaid)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-[var(--color-border-subtle)]">
                  <span className="font-semibold text-[var(--color-text-primary)]">Balance Due</span>
                  <span className="font-bold text-lg text-[var(--color-accent-amber)]">{money(balance)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Payment input */}
          <div className="w-52 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                Tender
              </p>
              <div className="flex gap-1">
                {TENDERS.map(({ type, label, icon: Icon }) => (
                  <button
                    key={type}
                    onClick={() => setTender(type)}
                    className={[
                      'flex-1 flex flex-col items-center gap-1 py-2 rounded-[var(--radius-md)] border text-xs font-medium transition-colors',
                      tender === type
                        ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber)]/10 text-[var(--color-accent-amber)]'
                        : 'border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)]',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <POSVisualNumpadField
                label="Amount"
                value={amount}
                onChange={setAmount}
                prefix={displayCurrency}
                quickValues={[
                  { label: 'Balance', value: balance.toFixed(2) },
                  { label: '+5', value: (enteredAmount + 5).toFixed(2) },
                  { label: '+10', value: (enteredAmount + 10).toFixed(2) },
                ]}
              />
            </div>

            {/* Cash change */}
            {tender === 'cash' && change > 0 && (
              <div className="rounded-[var(--radius-md)] bg-green-500/10 px-3 py-2 text-sm text-green-400 font-medium text-center">
                Change: {money(change)}
              </div>
            )}

            <Button
              className="w-full"
              onClick={handleProcess}
              loading={processPayment.isPending}
              disabled={!totals || enteredAmount <= 0 || unweighedItems.length > 0}
            >
              Process Payment
            </Button>
            <Button variant="secondary" className="w-full" onClick={handleLeaveUnpaid} disabled={!order || printing}>
              Not paid · print & close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
