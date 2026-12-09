import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useState, useEffect, useCallback, useRef } from 'react'
import { CreditCard, Banknote, Smartphone } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMenuItems, usePOSOrder, useProcessPayment } from '@/lib/queries/usePOS'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'
import { db } from '@/lib/db/database'
import { enqueueReceiptJob, processReceiptJob } from '@/lib/pos/printQueue'
import { DEFAULT_POS_CURRENCY, formatPOSMoney, restaurantFromResponse } from '@/lib/pos/currency'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { useNetworkStore } from '@/lib/store/useNetworkStore'
import { POSVisualNumpadField } from './POSVisualInput'
import { toast } from 'sonner'
import type { MenuItem, TenderType, POSCheckoutTotals, POSOrder } from '@/lib/types/pos'

interface Props {
  open: boolean
  onClose: () => void
  orderDocumentId: string
}

type TenderOption = { type: TenderType; label: string; icon: React.ElementType }

const TENDERS: TenderOption[] = [
  { type: 'cash', get label() { return translateUi("Cash") }, icon: Banknote },
  { type: 'card', get label() { return translateUi("Card") }, icon: CreditCard },
  { type: 'digital_wallet', get label() { return translateUi("Wallet") }, icon: Smartphone },
]

interface PaidSummary {
  amountPaid: number
  tipAmount: number
  taxTotal: number
  change: number
  tenderType: string
  tableName: string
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
  useUiLanguage()

  const { data: orderResp } = usePOSOrder(orderDocumentId)
  const order = (orderResp as any)?.data as POSOrder | null | undefined
  const { data: menuResp } = useMenuItems()
  const menuItems: MenuItem[] = (menuResp as any)?.data ?? []
  const menuById = new Map<string, MenuItem>(menuItems.map((item) => [item.documentId, item]))
  const isOnline = useNetworkStore((state) => state.isOnline)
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
  const [printing, setPrinting] = useState(false)
  const checkoutRequestRef = useRef(0)
  const paymentLockRef = useRef(false)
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
    const requestId = ++checkoutRequestRef.current
    setTotals(null)
    setAmount('')
    setTender('cash')
    const immediateTotals = localCheckoutTotals(order, restaurantCurrency)
    if (immediateTotals) {
      setTotals(immediateTotals)
      setAmount(immediateTotals.balance.toFixed(2))
    }
    setTotalsLoading(false)
    return () => {
      if (checkoutRequestRef.current === requestId) checkoutRequestRef.current += 1
    }
  }, [open, orderDocumentId, order, restaurantCurrency])

  // Reset on close
  useEffect(() => {
    if (!open) {
      checkoutRequestRef.current += 1
      paymentLockRef.current = false
      setTotals(null)
      setAmount('')
      setTender('cash')
    }
  }, [open])

  const balance = totals?.balance ?? 0
  const enteredAmount = parseFloat(amount) || 0

  const change = tender === 'cash' && enteredAmount > balance ? enteredAmount - balance : 0

  const withReceiptCategories = (sourceOrder: POSOrder): POSOrder => ({
    ...sourceOrder,
    orderItems: (sourceOrder.orderItems ?? []).map((item) => {
      const fullMenuItem = menuById.get(item.menuItem?.documentId)
      return fullMenuItem ? { ...item, menuItem: fullMenuItem } : item
    }),
  })

  const handleProcess = async () => {
    if (paymentLockRef.current || processPayment.isPending || enteredAmount <= 0 || balance <= 0) return
    if (!isOnline && tender !== 'cash') {
      toast.error(translateUi("Only cash can be recorded while this order is offline"))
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

    if (appliedAmount <= 0) return
    paymentLockRef.current = true
    try {
      await processPayment.mutateAsync({
        orderDocumentId,
        amount: appliedAmount,
        tenderType: tender,
        changeGiven: changeGiven > 0 ? changeGiven : undefined,
      })
      const savedOrder = await db.posOrders.get(orderDocumentId)
      const receiptOrder = savedOrder
        ? withReceiptCategories(savedOrder)
        : order ? withReceiptCategories(order) : null
      toast.success(translateUi("Order saved"))
      onClose()
      // Printing is deliberately detached from checkout completion. Cancelling
      // the USB chooser or losing the printer must never reject or roll back a sale.
      if (receiptOrder) void handleCheckoutPrint(receiptOrder, summary).catch(() => undefined)
    } finally {
      paymentLockRef.current = false
    }
  }

  const handleLeaveUnpaid = async () => {
    const savedOrder = await db.posOrders.get(orderDocumentId)
    const receiptOrder = savedOrder
      ? withReceiptCategories(savedOrder)
      : order ? withReceiptCategories(order) : null
    toast.success(translateUi("Order saved"))
    onClose()
    if (receiptOrder) void handleCheckoutPrint(receiptOrder, null).catch(() => undefined)
  }

  const handleCheckoutPrint = async (receiptOrder: POSOrder, summary: PaidSummary | null) => {
    try {
      setPrinting(true)
      const shouldPrintKitchen = !receiptOrder.kitchenPrintConfirmedAt || Number(receiptOrder.kitchenPrintProtocolVersion) < 3
      const kitchenOrder = receiptOrder
      const customerOrder = kitchenOrder ? {
        ...receiptOrder,
        orderItems: kitchenOrder.orderItems?.length ? kitchenOrder.orderItems : receiptOrder.orderItems,
        orderNumber: kitchenOrder.orderNumber ?? receiptOrder.orderNumber,
        orderNumberDate: kitchenOrder.orderNumberDate ?? receiptOrder.orderNumberDate,
        orderLabel: kitchenOrder.orderLabel ?? receiptOrder.orderLabel,
      } : receiptOrder
      // Persist both jobs before touching USB. Kitchen and customer tickets are
      // separate so a paper-out between them cannot make both states ambiguous.
      const kitchenJob = shouldPrintKitchen && kitchenOrder
        ? await enqueueReceiptJob({ order: kitchenOrder, restaurant, width: receiptWidth, method: printerMethod, kind: 'kitchen', allowUsbPrompt: false })
        : null
      const customerJob = await enqueueReceiptJob({ order: customerOrder, restaurant, payment: summary, width: receiptWidth, method: printerMethod, kind: 'customer', allowUsbPrompt: false })

      const kitchenResult = kitchenJob ? await processReceiptJob(kitchenJob.id) : null
      const customerResult = await processReceiptJob(customerJob.id)

      if (shouldPrintKitchen && kitchenOrder) {
        const attemptedAt = new Date().toISOString()
        await db.posOrders.update(receiptOrder.documentId, {
          kitchenPrintedAt: attemptedAt,
          kitchenPrintConfirmedAt: kitchenResult?.status === 'confirmed' ? attemptedAt : null,
          kitchenPrintProtocolVersion: 4,
          kitchenTicketSnapshot: kitchenOrder as any,
        })
      }
      const label = customerResult?.printerLabel ?? kitchenResult?.printerLabel
      if (label) setLastPrinter(label)
      if (kitchenResult?.status === 'uncertain') {
        toast.warning(translateUi("Check the kitchen printer before retrying; delivery could not be proven."))
      }
      if ((!kitchenResult || kitchenResult.status === 'confirmed') && customerResult?.status === 'confirmed') {
        toast.success(shouldPrintKitchen ? translateUi("Kitchen and customer receipts confirmed") : translateUi("Customer receipt confirmed"))
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : translateUi("Receipts remain saved in the print queue"))
      throw err
    } finally {
      setPrinting(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={translateUi("Checkout")} size="lg">
      <div className="flex gap-6">
          {/* Bill summary */}
          <div className="flex-1 space-y-3">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">{translateUi("Order Summary")}</p>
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
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--color-text-muted)]">{item.menuItem?.category?.name ?? translateUi("Menu item")}</p>
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0 font-bold leading-5 text-[var(--color-text-primary)]">
                        {item.weightGrams != null
                          ? `${item.weightGrams % 1000 === 0 ? `${item.weightGrams / 1000} kg` : `${item.weightGrams} g`} `
                          : `${item.quantity}× `}{item.menuItem?.name}
                        {item.variant ? <span className="ml-1 text-xs text-[var(--color-text-muted)]">({item.variant.name})</span> : null}
                        {item.weightIsEstimate === true && <span className="ml-1 text-[10px] font-semibold uppercase text-amber-400">{translateUi("estimate")}</span>}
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
                {translateUi("Weigh")}{" "}{unweighedItems.map((item) => item.menuItem?.name).filter(Boolean).join(', ')} {" "}{translateUi("and confirm the actual grams in the order before taking payment.")}</p>
            )}

            {totalsLoading ? (
              <div className="space-y-1 pt-3 border-t border-[var(--color-border-subtle)]">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="text" />)}
              </div>
            ) : totals && (
              <div className="space-y-1 pt-3 border-t border-[var(--color-border-subtle)] text-sm">
                <div className="flex justify-between">
                  <span className="text-[var(--color-text-muted)]">{translateUi("Subtotal")}</span>
                  <span className="text-[var(--color-text-secondary)]">{money(totals.subtotal)}</span>
                </div>
                {totals.totalPaid > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--color-text-muted)]">{translateUi("Paid")}</span>
                    <span className="text-[var(--color-text-secondary)]">{money(totals.totalPaid)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-[var(--color-border-subtle)]">
                  <span className="font-semibold text-[var(--color-text-primary)]">{translateUi("Balance Due")}</span>
                  <span className="font-bold text-lg text-[var(--color-accent-amber)]">{money(balance)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Payment input */}
          <div className="w-52 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                {translateUi("Tender")}</p>
              <div className="flex gap-1">
                {TENDERS.map(({ type, label, icon: Icon }) => (
                  <button
                    key={type}
                    onClick={() => setTender(type)}
                    className={[
                      'flex-1 flex flex-col items-center gap-1 py-2 rounded-[var(--radius-md)] border text-xs font-medium',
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
                label={translateUi("Amount")}
                value={amount}
                onChange={setAmount}
                prefix={displayCurrency}
                quickValues={[
                  { get label() { return translateUi("Balance") }, value: balance.toFixed(2) },
                  { label: '+5', value: (enteredAmount + 5).toFixed(2) },
                  { label: '+10', value: (enteredAmount + 10).toFixed(2) },
                ]}
              />
            </div>

            {/* Cash change */}
            {tender === 'cash' && change > 0 && (
              <div className="rounded-[var(--radius-md)] bg-green-500/10 px-3 py-2 text-sm text-green-400 font-medium text-center">
                {translateUi("Change:")}{" "}{money(change)}
              </div>
            )}

            <Button
              className="w-full"
              onClick={handleProcess}
              loading={processPayment.isPending}
              disabled={!totals || balance <= 0 || enteredAmount <= 0 || unweighedItems.length > 0}
            >
              {translateUi("Pay")}</Button>
            <Button variant="secondary" className="w-full" onClick={handleLeaveUnpaid} disabled={!order || printing}>
              {translateUi("Not paid · print & close")}</Button>
          </div>
      </div>
    </Modal>
  )
}
