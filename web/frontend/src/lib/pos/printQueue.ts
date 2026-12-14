import { db, type POSPrintJob } from '@/lib/db/database'
import { PrinterDeliveryError, printReceiptWithVerification, type PrintReceiptOptions } from './receiptPrinter'

function jobId(orderDocumentId: string, kind: 'kitchen' | 'customer') {
  return `checkout:${orderDocumentId}:${kind}:v1`
}

export async function enqueueReceiptJob(options: PrintReceiptOptions) {
  const kind = options.kind === 'kitchen' ? 'kitchen' : 'customer'
  const id = jobId(options.order.documentId, kind)
  const existing = await db.printJobs.get(id)
  if (existing) return existing
  const now = Date.now()
  const job: POSPrintJob = {
    id,
    orderDocumentId: options.order.documentId,
    kind,
    status: 'pending',
    payload: options as unknown as Record<string, unknown>,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  }
  await db.printJobs.put(job)
  return job
}

export async function processReceiptJob(id: string, allowUncertainRetry = false) {
  const job = await db.printJobs.get(id)
  if (!job || job.status === 'confirmed') return job
  if (job.kind === 'kitchen' && job.status === 'uncertain' && !allowUncertainRetry) return job

  const startedAt = Date.now()
  await db.printJobs.update(id, {
    status: 'printing',
    attempts: job.attempts + 1,
    updatedAt: startedAt,
    error: undefined,
  })
  try {
    const result = await printReceiptWithVerification(job.payload as unknown as PrintReceiptOptions)
    const confirmed = result.verification === 'printer-status'
    await db.printJobs.update(id, {
      status: confirmed ? 'confirmed' : 'uncertain',
      sentAt: Date.now(),
      ...(confirmed ? { confirmedAt: Date.now() } : {}),
      printerLabel: result.label,
      error: confirmed ? undefined : 'Printer accepted the data but did not expose physical status confirmation.',
      updatedAt: Date.now(),
    })
  } catch (error) {
    const uncertain = error instanceof PrinterDeliveryError && error.delivery === 'uncertain'
    await db.printJobs.update(id, {
      status: uncertain ? 'uncertain' : 'failed',
      error: error instanceof Error ? error.message : 'Printing failed',
      updatedAt: Date.now(),
    })
  }
  return db.printJobs.get(id)
}

export async function confirmReceiptJob(id: string) {
  const job = await db.printJobs.get(id)
  await db.printJobs.update(id, { status: 'confirmed', confirmedAt: Date.now(), updatedAt: Date.now(), error: undefined })
  if (job?.kind === 'kitchen') {
    const confirmedAt = new Date().toISOString()
    const directOrder = await db.posOrders.get(job.orderDocumentId)
    const order = directOrder ?? await db.posOrders.filter((candidate) => candidate.clientRequestId === job.orderDocumentId).first()
    if (order) await db.posOrders.update(order.documentId, {
      kitchenPrintedAt: confirmedAt,
      kitchenPrintConfirmedAt: confirmedAt,
      kitchenPrintProtocolVersion: 4,
    })
  }
}

export async function clearPrintQueue() {
  await db.printJobs.clear()
}

let automaticDrain: Promise<void> | null = null

export function processAutomaticPrintQueue() {
  if (automaticDrain) return automaticDrain
  automaticDrain = (async () => {
    const jobs = await db.printJobs.where('status').anyOf('pending', 'failed').sortBy('createdAt')
    for (const job of jobs) {
      // Receiver jobs have their own cross-tab lock and explicit retry policy.
      // Opening a counter POS must not drain another receiver's tickets.
      if (job.id.startsWith('checkout:receiver:')) continue
      // Each ticket is independent. A kitchen paper/status failure must never
      // prevent the customer receipt behind it from getting its own attempt.
      await processReceiptJob(job.id)
    }
  })().finally(() => { automaticDrain = null })
  return automaticDrain
}
