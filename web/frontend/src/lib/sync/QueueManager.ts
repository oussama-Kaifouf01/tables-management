import { db } from '@/lib/db/database'
import { strapiGet, strapiPost, strapiPut, strapiPatch, strapiDelete, StrapiError } from '@/lib/strapi'
import { eventBus } from '@/lib/eventBus/events'

// Re-export so existing importers keep working
export type { HttpMethod, QueuedOp } from '@/lib/db/database'

const MAX_RETRIES = 3
let activeDrain: Promise<ProcessResult> | null = null
let drainRequested = false
let lastEnqueuedAt = 0
const resolvedIdCache: Record<string, string> = {}

export interface ProcessResult {
  succeeded: number
  failed: number
}

/**
 * Substitute any tempId references in a string with the resolved real documentId.
 */
function resolveStr(s: string, resolvedIds: Record<string, string>): string {
  let resolved = s
  for (const [tempId, realId] of Object.entries(resolvedIds)) {
    resolved = resolved.replace(tempId, realId)
  }
  return resolved
}

/**
 * Recursively walk a request body and substitute any tempId strings with the
 * resolved real documentId. This handles relations like `booking: 'temp-123'`
 * that reference an entity created earlier in the same sync pass.
 */
function resolveBody(body: unknown, resolvedIds: Record<string, string>): unknown {
  if (typeof body === 'string') return resolveStr(body, resolvedIds)
  if (Array.isArray(body)) return body.map((item) => resolveBody(item, resolvedIds))
  if (body !== null && typeof body === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      out[k] = resolveBody(v, resolvedIds)
    }
    return out
  }
  return body
}

export const queueManager = {
  resolveId(id: string): string {
    return resolvedIdCache[id] ?? id
  },

  async enqueue(
    op: Omit<import('@/lib/db/database').QueuedOp, 'id' | 'idempotencyKey' | 'createdAt' | 'retries'> & { idempotencyKey?: string },
  ): Promise<void> {
    const id = crypto.randomUUID()
    // IndexedDB does not guarantee insertion order for duplicate index values.
    // An order, its items, and its payment are often queued in one millisecond,
    // so give every operation a strictly increasing value to preserve causality.
    const createdAt = Math.max(Date.now(), lastEnqueuedAt + 1)
    lastEnqueuedAt = createdAt
    await db.syncQueue.add({
      ...op,
      path: resolveStr(op.path, resolvedIdCache),
      body: resolveBody(op.body, resolvedIdCache),
      id,
      idempotencyKey: op.idempotencyKey ?? id,
      createdAt,
      retries: 0,
    })
    // If a drain already took its queue snapshot, make it take another pass
    // before it reports completion. This keeps rapid optimistic actions from
    // waiting for the periodic background sync.
    if (activeDrain) drainRequested = true
  },

  async processAll(): Promise<ProcessResult> {
    if (activeDrain) return activeDrain
    activeDrain = (async () => {
      const total: ProcessResult = { succeeded: 0, failed: 0 }
      do {
        drainRequested = false
        const pass = await this.processAllUnlocked()
        total.succeeded += pass.succeeded
        total.failed += pass.failed
      } while (drainRequested)
      return total
    })()
    try {
      return await activeDrain
    } finally {
      activeDrain = null
    }
  },

  async processAllUnlocked(): Promise<ProcessResult> {
    const queue = await db.syncQueue.orderBy('createdAt').toArray()
    if (queue.length === 0) return { succeeded: 0, failed: 0 }

    eventBus.emit('sync:started', { queueLength: queue.length })

    let succeeded = 0
    let failed = 0
    const toDelete: string[] = []
    // Accumulates tempId→realId mappings as POSTs succeed, for path substitution
    const resolvedIds: Record<string, string> = { ...resolvedIdCache }

    for (const op of queue) {
      const resolvedPath = resolveStr(op.path, resolvedIds)
      const resolvedBody = resolveBody(op.body, resolvedIds)

      try {
        let result: { data?: { documentId?: string } } | undefined

        if (op.method === 'POST')        result = await strapiPost(resolvedPath, resolvedBody)
        else if (op.method === 'PUT')    result = await strapiPut(resolvedPath, resolvedBody)
        else if (op.method === 'PATCH')  result = await strapiPatch(resolvedPath, resolvedBody)
        else if (op.method === 'DELETE') await strapiDelete(resolvedPath)

        succeeded++
        toDelete.push(op.id)

        if (op.tempId && op.method === 'POST') {
          const responseData = result?.data as any
          const serverDocumentId = responseData?.documentId ?? responseData?.payment?.documentId ?? ''
          resolvedIds[op.tempId] = serverDocumentId
          if (serverDocumentId) {
            resolvedIdCache[op.tempId] = serverDocumentId
            // Rewrite operations that arrived after this drain took its snapshot.
            // This persists the mapping so a later drain or page reload cannot send
            // a child write with a parent temp ID that has already been removed.
            const pendingOperations = await db.syncQueue.toArray()
            await Promise.all(pendingOperations
              .filter((pending) => pending.id !== op.id)
              .map((pending) => db.syncQueue.update(pending.id, {
                path: resolveStr(pending.path, resolvedIds),
                body: resolveBody(pending.body, resolvedIds),
              })))
          }

          if (op.path === '/api/bookings') {
            // Bookings use the eventBus so useBookingStore can react
            eventBus.emit('booking:synced', { tempId: op.tempId, serverDocumentId })
          } else if (op.path === '/api/booking-pre-order-items') {
            // Replace temp pre-order item in Dexie with the real record
            const temp = await db.preOrderItems.get(op.tempId)
            if (temp && serverDocumentId) {
              await db.preOrderItems.delete(op.tempId)
              await db.preOrderItems.put({ ...temp, documentId: serverDocumentId })
            }
          } else if (op.path === '/api/pos/orders' || /^\/api\/pos\/bookings\/.+\/ensure-order$/.test(op.path)) {
            // Replace temp POS order with the real one fetched from server
            const tempOrder = await db.posOrders.get(op.tempId)
            if (tempOrder && serverDocumentId) {
              try {
                const fullResp = await strapiGet(`/api/pos/orders/${serverDocumentId}`, {
                  populate: {
                    table: true,
                    orderItems: { populate: { menuItem: { populate: { category: true } }, variant: true } },
                    payments: true,
                    booking: true,
                  },
                })
                const realOrder = (fullResp as any)?.data ?? fullResp
                if (realOrder?.documentId) {
                  const localStatusIsNewer = ['sent', 'partially_paid', 'paid', 'voided', 'closed'].includes(tempOrder.status)
                  await db.transaction('rw', db.posOrders, async () => {
                    await db.posOrders.put({
                      ...realOrder,
                      ...(localStatusIsNewer ? { status: tempOrder.status } : {}),
                      closedAt: tempOrder.closedAt ?? realOrder.closedAt ?? null,
                      orderNumber: realOrder.orderNumber ?? tempOrder.orderNumber,
                      orderNumberDate: realOrder.orderNumberDate ?? tempOrder.orderNumberDate,
                      tableDocId: realOrder.table?.documentId ?? '',
                      orderItems: [
                        ...(realOrder.orderItems ?? []),
                        ...(tempOrder.orderItems ?? []).filter((item) => item.documentId.startsWith('temp-')),
                      ],
                      payments: [
                        ...(realOrder.payments ?? []),
                        ...(tempOrder.payments ?? []).filter((payment) => payment.documentId.startsWith('temp-')),
                      ],
                      localDraftDirty: false,
                    })
                    await db.posOrders.delete(op.tempId!)
                  })
                }
              } catch {
                // Offline during sync cleanup — preserve temp data with real ID
                await db.transaction('rw', db.posOrders, async () => {
                  await db.posOrders.put({ ...tempOrder, documentId: serverDocumentId })
                  await db.posOrders.delete(op.tempId!)
                })
              }
            }
          } else if (op.path === '/api/pos-order-items') {
            // Replace temp item inside its parent POS order
            const allOrders = await db.posOrders.toArray()
            const parentOrder = allOrders.find((o) => o.orderItems?.some((i) => i.documentId === op.tempId))
            if (parentOrder && serverDocumentId) {
              const serverItem = (result as any)?.data
              const newItems = parentOrder.orderItems.map((i) => {
                if (i.documentId !== op.tempId) return i
                // Preserve menuItem/variant from temp (server may not populate them)
                if (serverItem) return { ...i, ...serverItem, menuItem: serverItem.menuItem ?? i.menuItem, variant: serverItem.variant ?? i.variant }
                return { ...i, documentId: serverDocumentId }
              })
              await db.posOrders.update(parentOrder.documentId, { orderItems: newItems })
            }
          } else if (op.path === '/api/pos/payments') {
            // Replace temp payment inside its parent POS order
            const body = resolvedBody as any
            const orderDocId = body?.orderDocumentId
            if (orderDocId) {
              const order = await db.posOrders.get(orderDocId)
              if (order && serverDocumentId) {
                const serverPay = (result as any)?.data?.payment ?? (result as any)?.data
                const serverOrderStatus = (result as any)?.data?.orderStatus
                const newPayments = order.payments.map((p) => {
                  if (p.documentId !== op.tempId) return p
                  return serverPay ? { ...p, ...serverPay } : { ...p, documentId: serverDocumentId }
                })
                await db.posOrders.update(orderDocId, {
                  payments: newPayments,
                  ...(serverOrderStatus ? {
                    status: serverOrderStatus,
                    ...(serverOrderStatus === 'paid' && !order.closedAt ? { closedAt: new Date().toISOString() } : {}),
                  } : {}),
                  ...((result as any)?.data?.orderNumber != null ? {
                    orderNumber: (result as any).data.orderNumber,
                    orderNumberDate: (result as any).data.orderNumberDate ?? null,
                    orderLabel: (result as any).data.orderLabel ?? null,
                  } : {}),
                })
              }
            }
          }
        }

        const updatedItemMatch = op.method === 'PUT' && resolvedPath.match(/^\/api\/pos-order-items\/([^/]+)$/)
        if (updatedItemMatch) {
          const serverItem = (result as any)?.data
          if (serverItem) {
            const allOrders = await db.posOrders.toArray()
            const parentOrder = allOrders.find((order) => order.orderItems?.some((item) => item.documentId === updatedItemMatch[1]))
            if (parentOrder) {
              await db.posOrders.update(parentOrder.documentId, {
                orderItems: parentOrder.orderItems.map((item) => item.documentId === updatedItemMatch[1]
                  ? { ...item, ...serverItem, menuItem: serverItem.menuItem ?? item.menuItem, variant: serverItem.variant ?? item.variant }
                  : item),
              })
            }
          }
        }
      } catch (err) {
        // A locally completed sale is durable data. If its parent order cannot
        // be uploaded (expired device auth, temporary validation mismatch, or
        // any other response), keep both the order and the entire dependent
        // queue. Continuing would send its items/payments with an unresolved
        // temp ID and the old cleanup path could erase the offline sale.
        if (op.method === 'POST' && (op.path === '/api/pos/orders' || /^\/api\/pos\/bookings\/.+\/ensure-order$/.test(op.path))) {
          failed++
          await db.syncQueue.update(op.id, { retries: Math.min(MAX_RETRIES, op.retries + 1) })
          break
        }
        if (err instanceof StrapiError && err.status === 409) {
          await db.syncConflicts.put({
            id: crypto.randomUUID(),
            operationId: op.id,
            path: resolvedPath,
            localBody: resolvedBody,
            serverState: err.details,
            message: err.message,
            createdAt: Date.now(),
          })
          failed++
          toDelete.push(op.id)
          continue
        }
        const isClientError = err instanceof StrapiError && err.status < 500
        const exhausted = op.retries + 1 >= MAX_RETRIES

        if (isClientError) {
          failed++
          toDelete.push(op.id)
          if (op.tempId) {
            if (op.path === '/api/bookings') {
              eventBus.emit('booking:sync-failed', {
                tempId: op.tempId,
                error: err instanceof Error ? err.message : 'Unknown error',
              })
            } else if (op.path === '/api/booking-pre-order-items') {
              await db.preOrderItems.delete(op.tempId)
            } else if (op.path === '/api/pos-order-items') {
              // Remove temp item from parent order
              const allOrders = await db.posOrders.toArray()
              const parentOrder = allOrders.find((o) => o.orderItems?.some((i) => i.documentId === op.tempId))
              if (parentOrder) {
                await db.posOrders.update(parentOrder.documentId, {
                  orderItems: parentOrder.orderItems.filter((i) => i.documentId !== op.tempId),
                })
              }
            } else if (op.path === '/api/pos/payments') {
              // Remove temp payment from parent order
              const body = resolvedBody as any
              const orderDocId = body?.orderDocumentId
              if (orderDocId) {
                const order = await db.posOrders.get(orderDocId)
                if (order) {
                  await db.posOrders.update(orderDocId, {
                    payments: order.payments.filter((p) => p.documentId !== op.tempId),
                  })
                }
              }
            }
          }
        } else {
          // Server/network failures must never silently discard a sale.
          await db.syncQueue.update(op.id, { retries: exhausted ? MAX_RETRIES : op.retries + 1 })
        }
      }
    }

    await db.syncQueue.bulkDelete(toDelete)
    eventBus.emit('sync:completed', { succeeded, failed })
    return { succeeded, failed }
  },

  async getQueueLength(): Promise<number> {
    return db.syncQueue.count()
  },
}
