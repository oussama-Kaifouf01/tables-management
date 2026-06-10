import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { motion } from 'framer-motion'
import { X, Send, CreditCard, Trash2, Plus, AlertTriangle } from 'lucide-react'
import { slideInRight } from '@/lib/motion'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { Modal } from '@/components/ui/Modal'
import { MenuItemPickerModal } from './MenuItemPickerModal'
import { POSCheckoutModal } from './POSCheckoutModal'
import {
  usePOSOrders,
  usePOSOrder,
  useCreatePOSOrder,
  useSendToKitchen,
  useVoidOrder,
  useRemoveOrderItem,
} from '@/lib/queries/usePOS'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import type { POSOrderStatus, POSOrder } from '@/lib/types/pos'

const TODAY = format(new Date(), 'yyyy-MM-dd')

interface Props {
  tableDocumentId: string
  tableName: string
  onClose: () => void
}

const STATUS_COLOR: Record<POSOrderStatus, string> = {
  open: 'bg-green-500/10 text-green-400',
  sent: 'bg-amber-500/10 text-amber-400',
  partially_paid: 'bg-amber-500/10 text-amber-400',
  paid: 'bg-blue-500/10 text-blue-400',
  voided: 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]',
  closed: 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]',
}

const STATUS_LABEL: Record<POSOrderStatus, string> = {
  open: 'Open',
  sent: 'Sent',
  partially_paid: 'Partial',
  paid: 'Paid',
  voided: 'Voided',
  closed: 'Closed',
}

const COURSE_ORDER = ['starter', 'main', 'dessert', 'drink', 'side'] as const

function OrderOpenForm({ tableDocumentId, tableName }: { tableDocumentId: string; tableName: string }) {
  const [covers, setCovers] = useState(2)
  const [notes, setNotes] = useState('')
  const createOrder = useCreatePOSOrder()

  const handleOpen = () => {
    createOrder.mutate({ tableDocumentId, covers, notes: notes || undefined })
  }

  return (
    <div className="flex flex-col gap-4 p-4 flex-1">
      <p className="text-sm text-[var(--color-text-secondary)]">
        No active order for <strong>{tableName}</strong> today.
      </p>
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1">Covers</label>
          <input
            type="number"
            min="1"
            max="50"
            value={covers}
            onChange={(e) => setCovers(parseInt(e.target.value) || 1)}
            className="w-full h-10 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent-amber)]/30"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--color-text-secondary)] mb-1">Notes (optional)</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Allergy info, special requests…"
            className="w-full h-10 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] border border-[var(--color-border-default)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent-amber)]/30"
          />
        </div>
      </div>
      <Button onClick={handleOpen} loading={createOrder.isPending} className="w-full">
        Open Order
      </Button>
    </div>
  )
}

function OrderView({ order, onClose }: { order: POSOrder; onClose: () => void }) {
  const currency = usePOSCurrency()
  const money = useMemo(() => (amount: number) => formatPOSMoney(amount, currency), [currency])
  const { data: orderResp, isLoading } = usePOSOrder(order.documentId)
  const fullOrder = (((orderResp as any)?.data ?? order) as POSOrder)

  const sendToKitchen = useSendToKitchen()
  const voidOrder = useVoidOrder()
  const removeItem = useRemoveOrderItem()

  const [showPicker, setShowPicker] = useState(false)
  const [showCheckout, setShowCheckout] = useState(false)
  const [showVoidConfirm, setShowVoidConfirm] = useState(false)

  if (isLoading && !fullOrder) {
    return (
      <div className="p-4 space-y-3">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="text" />)}
      </div>
    )
  }

  const activeItems = fullOrder.orderItems?.filter((i) => i.status !== 'voided') ?? []
  const pendingItems = activeItems.filter((i) => i.status === 'pending')
  const subtotal = activeItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0)

  const itemsByCourse = COURSE_ORDER.reduce(
    (acc, course) => {
      const courseItems = activeItems.filter((i) => i.course === course)
      if (courseItems.length > 0) acc[course] = courseItems
      return acc
    },
    {} as Record<string, typeof activeItems>,
  )

  // Also collect uncategorized / other courses
  const knownCourses = new Set(COURSE_ORDER as readonly string[])
  const otherItems = activeItems.filter((i) => !knownCourses.has(i.course))
  if (otherItems.length > 0) (itemsByCourse as any)['other'] = otherItems

  const ITEM_STATUS_DOT: Record<string, string> = {
    pending: 'bg-[var(--color-text-muted)]',
    sent: 'bg-amber-400',
    in_progress: 'bg-orange-400',
    ready: 'bg-green-400',
    served: 'bg-blue-400',
    voided: 'bg-red-400',
  }

  return (
    <>
      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto">
        {/* Order meta */}
        <div className="px-4 py-3 border-b border-[var(--color-border-subtle)] space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-sm text-[var(--color-text-muted)]">
              {fullOrder.covers != null ? `${fullOrder.covers} cover${fullOrder.covers !== 1 ? 's' : ''}` : 'No cover count'}
            </span>
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">{money(subtotal)}</span>
          </div>
          {fullOrder.notes && (
            <p className="text-xs text-[var(--color-text-muted)] italic">{fullOrder.notes}</p>
          )}
        </div>

        {/* Items by course */}
        <div className="p-4 space-y-4">
          {Object.entries(itemsByCourse).map(([course, courseItems]) => (
            <div key={course}>
              <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-2 capitalize">
                {course}
              </p>
              <div className="space-y-1">
                {courseItems.map((item) => (
                  <div key={item.documentId} className="flex items-center gap-2 group">
                    <div className={`h-2 w-2 rounded-full shrink-0 ${ITEM_STATUS_DOT[item.status] ?? 'bg-gray-400'}`} />
                    <span className="flex-1 text-sm text-[var(--color-text-primary)] truncate">
                      {item.quantity}× {item.menuItem?.name}
                      {item.variant ? ` — ${item.variant.name}` : ''}
                    </span>
                    <span className="text-xs text-[var(--color-text-muted)] shrink-0">
                      {money(item.unitPrice * item.quantity)}
                    </span>
                    {item.status === 'pending' && (
                      <button
                        onClick={() => removeItem.mutate({ documentId: item.documentId, orderDocumentId: fullOrder.documentId })}
                        className="opacity-0 group-hover:opacity-100 shrink-0 h-5 w-5 flex items-center justify-center rounded text-[var(--color-text-muted)] hover:text-[var(--color-accent-red)] transition-all"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {activeItems.length === 0 && (
            <p className="text-sm text-[var(--color-text-muted)] text-center py-4">No items yet.</p>
          )}

          <button
            onClick={() => setShowPicker(true)}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-default)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-border-strong)] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add Items
          </button>
        </div>

        {/* Kitchen status */}
        {activeItems.length > 0 && (
          <div className="px-4 pb-4 border-t border-[var(--color-border-subtle)] pt-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
                Kitchen
              </p>
              <div className="flex gap-3 text-xs text-[var(--color-text-muted)]">
                <span>{pendingItems.length} pending</span>
                <span>{activeItems.filter((i) => i.status === 'sent' || i.status === 'in_progress').length} in progress</span>
                <span>{activeItems.filter((i) => i.status === 'ready').length} ready</span>
              </div>
            </div>
            <Button
              size="sm"
              className="w-full"
              variant="secondary"
              disabled={pendingItems.length === 0}
              loading={sendToKitchen.isPending}
              onClick={() => sendToKitchen.mutate(fullOrder.documentId)}
            >
              <Send className="h-4 w-4" />
              Send to Kitchen
            </Button>
          </div>
        )}

        {/* Payments */}
        {fullOrder.payments?.length > 0 && (
          <div className="px-4 pb-4 border-t border-[var(--color-border-subtle)] pt-3 space-y-1">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
              Payments
            </p>
            {fullOrder.payments.map((p) => (
              <div key={p.documentId} className="flex items-center justify-between text-sm">
                <span className="capitalize text-[var(--color-text-secondary)]">
                  {p.tenderType.replace('_', ' ')}
                </span>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-1.5 py-0.5 rounded-full ${p.status === 'completed' ? 'bg-green-500/10 text-green-400' : 'bg-[var(--color-bg-elevated)] text-[var(--color-text-muted)]'}`}>
                    {p.status}
                  </span>
                  <span className="font-medium text-[var(--color-text-primary)]">{money(p.amount)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fixed footer */}
      <div className="shrink-0 p-4 border-t border-[var(--color-border-subtle)] flex items-center gap-2">
        <Button
          variant="danger"
          size="sm"
          onClick={() => setShowVoidConfirm(true)}
          disabled={['paid', 'voided'].includes(fullOrder.status)}
        >
          <Trash2 className="h-4 w-4" />
          Void
        </Button>
        <Button
          className="flex-1"
          onClick={() => setShowCheckout(true)}
          disabled={activeItems.length === 0 || fullOrder.status === 'voided'}
        >
          <CreditCard className="h-4 w-4" />
          Checkout
        </Button>
      </div>

      <MenuItemPickerModal
        open={showPicker}
        onClose={() => setShowPicker(false)}
        orderDocumentId={fullOrder.documentId}
      />
      <POSCheckoutModal
        open={showCheckout}
        onClose={() => setShowCheckout(false)}
        orderDocumentId={fullOrder.documentId}
      />

      {/* Void confirm */}
      <Modal open={showVoidConfirm} onClose={() => setShowVoidConfirm(false)} title="Void Order" size="sm">
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
            <AlertTriangle className="h-5 w-5 text-[var(--color-accent-red)] shrink-0" />
            This will void the entire order and cannot be undone.
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowVoidConfirm(false)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={voidOrder.isPending}
              onClick={() => {
                voidOrder.mutate(fullOrder.documentId, {
                  onSuccess: () => { setShowVoidConfirm(false); onClose() },
                })
              }}
            >
              Void Order
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}

export function POSOrderPanel({ tableDocumentId, tableName, onClose }: Props) {
  const { data: ordersResp } = usePOSOrders(TODAY)
  const orders: POSOrder[] = (ordersResp as any)?.data ?? []

  const activeOrder = orders.find(
    (o) =>
      o.table?.documentId === tableDocumentId &&
      o.status !== 'voided' &&
      o.status !== 'paid',
  ) ?? null

  return (
    <motion.div
      {...slideInRight}
      className="fixed right-0 top-0 bottom-0 w-full max-w-sm bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] z-50 flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-display font-semibold text-[var(--color-text-primary)] truncate">
            {tableName}
          </h3>
          {activeOrder && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[activeOrder.status]}`}>
              {STATUS_LABEL[activeOrder.status]}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {activeOrder ? (
        <OrderView order={activeOrder} onClose={onClose} />
      ) : (
        <OrderOpenForm tableDocumentId={tableDocumentId} tableName={tableName} />
      )}
    </motion.div>
  )
}
