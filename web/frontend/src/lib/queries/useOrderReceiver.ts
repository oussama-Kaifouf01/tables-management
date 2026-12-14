import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { strapiGet, strapiPost } from '@/lib/strapi'
import { useAppStore } from '@/lib/store/useAppStore'
import { db } from '@/lib/db/database'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import { enqueueReceiptJob, processReceiptJob, confirmReceiptJob } from '@/lib/pos/printQueue'
import { receiverReceipt, receiverReceiptText, receiverLocalParts, type ReceiverOrder } from '@/lib/pos/receiver'
import type { ReceiverPreferences } from '@/lib/store/useReceiverStore'
import type { CustomerOrderStatus } from '@/lib/types/customerOrder'
import type { Restaurant } from './useRestaurants'
import { toast } from 'sonner'
import { translateUi as t } from '@/lib/uiTranslation'

export function receiverDeviceId() { try { return JSON.parse(localStorage.getItem('ordevo_pos_device') ?? '{}').documentId as string || '' } catch { return '' } }
export interface ReceiverSnapshot { orders: ReceiverOrder[]; counter: number; device: { documentId: string; deviceName: string; printerConfig?: { serialNumber?: string; enabled?: boolean; bindStatus?: string } } }
export function useReceiverOrders(date: string, pollSeconds: number) {
  const restaurantId = useAppStore(s => s.restaurantId)
  return useQuery({ queryKey: ['receiver', restaurantId, receiverDeviceId(), date], enabled: !!restaurantId,
    queryFn: async () => (await strapiPost<ReceiverSnapshot>('/api/pos/receiver/sync', { date, deviceId: receiverDeviceId() })).data,
    // Keep the last snapshot visible while polling or manually refreshing. The
    // new snapshot replaces it atomically when the request completes.
    placeholderData: previous => previous,
    refetchInterval: pollSeconds * 1000, refetchIntervalInBackground: true, staleTime: 5000 })
}
export function useReceiverMutation() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: async ({ order, status, minutes, readyDate, readyTime }: { order: ReceiverOrder; status: CustomerOrderStatus; minutes?: number; readyDate?: string; readyTime?: string }) => {
    const ready = receiverLocalParts(new Date(Date.now() + (minutes ?? 15) * 60000), order.receiverTimezone)
    const patch = { status, ...(status === 'approved' ? { estimatedReadyMinutes: minutes, date: readyDate ?? ready.date, time: readyTime ?? ready.time } : {}) }
    await strapiPost('/api/pos/receiver/transition', { ...patch, deviceId: receiverDeviceId(), orderId: order.documentId, expectedStatus: order.status })
    return { ...order, ...patch, updatedAt: new Date().toISOString() } as ReceiverOrder
  }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['receiver'] }) }, onError: (e: Error) => toast.error(e.message) })
}
export function useReceiverCommand() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: ({ action, data = {} }: { action: 'end-day' | 'printer' | 'availability'; data?: Record<string, unknown> }) => strapiPost(`/api/pos/receiver/${action}`, { deviceId: receiverDeviceId(), ...data }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['receiver'] }); void qc.invalidateQueries({ queryKey: ['my-restaurant'] }) }, onError: (e: Error) => toast.error(e.message) })
}
export function useReceiverPrintJobs(deviceId?: string) {
  const restaurantId = useAppStore(s => s.restaurantId)
  const prefix = `checkout:receiver:${deviceId}:`
  const local = useLiveQuery(() => db.printJobs.filter(j => j.id.startsWith(prefix)).reverse().sortBy('createdAt'), [prefix])
  useEffect(() => {
    if (!deviceId) return
    const tick = async () => {
      const jobs = await db.printJobs.filter(j => j.id.startsWith(prefix)).toArray()
      for (const job of jobs) {
        if (job.status === 'printing' && job.updatedAt < Date.now() - 120000) await db.printJobs.update(job.id, { status: 'uncertain', error: t('Check the printer before retrying.') })
        if (job.status === 'pending' && (job.payload as any).method !== 'system') await processReceiverJob(job.id)
      }
    }
    const timer = window.setInterval(() => void tick().catch(() => undefined), 5000)
    return () => window.clearInterval(timer)
  }, [deviceId, prefix])
  const cloud = useQuery({ queryKey: ['receiver-print-jobs', restaurantId, deviceId], enabled: !!restaurantId && !!deviceId,
    queryFn: async () => (await strapiGet<Array<{ documentId: string; orderId: string; status: string; failureReason?: string; createdAt: string }>>('/api/pos/receiver/print-jobs', { deviceId })).data,
    refetchInterval: 10000 })
  return { local: local ?? [], cloud }
}
export function useReceiverPrint() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: async ({ order, kind, settings, restaurant, deviceId, duplicate = false, copy = 0 }: {
    order: ReceiverOrder; kind: 'kitchen' | 'customer'; settings: ReceiverPreferences; restaurant?: Restaurant; deviceId: string; duplicate?: boolean; copy?: number
  }) => {
    const key = `receiver:${deviceId}:${order.documentId}:${kind}:${copy}${duplicate ? `:${crypto.randomUUID()}` : ''}`
    if (settings.transport === 'cloud') {
      await strapiPost('/api/pos/receiver/print', { deviceId, orderId: order.documentId, requestKey: key,
        text: receiverReceiptText(order, kind, restaurant?.name ?? '', restaurant?.currency ?? 'EUR', settings.readyTime) })
      return 'pending'
    }
    const printer = usePOSPrinterStore.getState()
    const receipt = receiverReceipt(order, settings.readyTime, kind)
    const enqueue = () => enqueueReceiptJob({ order: { ...receipt, documentId: key }, restaurant, kind, receiverDetails: receipt.notes.split(' · '), method: printer.method, width: printer.receiptWidth, allowUsbPrompt: false })
    const job = await (navigator.locks ? navigator.locks.request(`receiver-enqueue:${key}`, enqueue) : enqueue())
    // System print windows must open from a deliberate print click, never polling.
    if (printer.method === 'system' && !duplicate) return 'pending'
    return (await processReceiverJob(job.id))?.status
  }, onSuccess: (status) => {
    void qc.invalidateQueries({ queryKey: ['receiver-print-jobs'] })
    if (status === 'failed' || status === 'uncertain') toast.warning(t('Check the printer before retrying.'))
    else toast.success(t(status === 'confirmed' ? 'Printer confirmed the ticket' : 'Print queued — check printer status'))
  }, onError: (e: Error) => toast.error(e.message) })
}
export function useReceiverLocalPrintAction() {
  return useMutation({ mutationFn: async ({ id, action }: { id: string; action: 'confirm' | 'retry' }) => { if (action === 'confirm') await confirmReceiptJob(id); else await processReceiverJob(id, true) }, onError: (e: Error) => toast.error(e.message) })
}

async function processReceiverJob(id: string, explicit = false) {
  const run = async () => {
    const job = await db.printJobs.get(id)
    if (!job || job.status === 'printing' || (!explicit && job.status !== 'pending')) return job
    return processReceiptJob(id, explicit)
  }
  return navigator.locks ? navigator.locks.request(`receiver-print:${id}`, run) : run()
}

export function useReceiverTestPrint(deviceId?: string) {
  return useMutation({ mutationFn: () => strapiPost('/api/pos/receiver/print', { deviceId, text: 'ORDEVO\nTHIS IS A TEST', requestKey: `test:${crypto.randomUUID()}` }), onSuccess: () => toast.success(t('Print queued — check printer status')), onError: (e: Error) => toast.error(e.message) })
}
