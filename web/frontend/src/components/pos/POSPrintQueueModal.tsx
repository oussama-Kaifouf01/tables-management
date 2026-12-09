import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { AlertTriangle, Check, Printer, RefreshCw, Trash2, X } from 'lucide-react'
import { db } from '@/lib/db/database'
import { clearPrintQueue, confirmReceiptJob, processAutomaticPrintQueue, processReceiptJob } from '@/lib/pos/printQueue'
import { Button } from '@/components/ui/Button'
import { toast } from 'sonner'

export function useUnresolvedPrintJobCount() {
  return useLiveQuery(() => db.printJobs.where('status').anyOf('pending', 'printing', 'failed', 'uncertain').count(), [], 0)
}

export function POSPrintQueueWorker() {
  useUiLanguage()

  const pendingJobs = useLiveQuery(
    () => db.printJobs.where('status').equals('pending').count(),
    [],
    0,
  )
  useEffect(() => {
    const retry = () => { void processAutomaticPrintQueue() }
    // A job left in "printing" means the page or device stopped mid-transfer.
    // Its physical outcome is unknown, so recover it as uncertain, never retry.
    void db.printJobs.where('status').equals('printing').modify({ status: 'uncertain', updatedAt: Date.now() }).then(retry)
    const usb = (navigator as Navigator & { usb?: EventTarget }).usb
    usb?.addEventListener('connect', retry)
    window.addEventListener('focus', retry)
    // Opening/closing the XP-Q838L lid does not emit a WebUSB connect event.
    // Poll only the durable queue; processing itself stops immediately when the
    // printer is still unavailable and never opens the USB chooser.
    const timer = window.setInterval(retry, 5_000)
    return () => {
      usb?.removeEventListener('connect', retry)
      window.removeEventListener('focus', retry)
      window.clearInterval(timer)
    }
  }, [])
  useEffect(() => {
    if (pendingJobs > 0) void processAutomaticPrintQueue()
  }, [pendingJobs])
  return null
}

export function POSPrintQueueModal({ onClose }: { onClose: () => void }) {
  useUiLanguage()

  const jobs = useLiveQuery(
    () => db.printJobs.orderBy('createdAt').reverse().filter((job) => job.status !== 'confirmed').toArray(),
    [],
    [],
  )

  const retry = async (id: string, uncertainKitchen: boolean) => {
    if (uncertainKitchen && !window.confirm(translateUi("The kitchen ticket may already have printed. Reprint it anyway?"))) return
    const result = await processReceiptJob(id, uncertainKitchen)
    if (result?.status === 'confirmed') toast.success(translateUi("Printer confirmed the ticket"))
    else if (result?.status === 'uncertain') toast.warning(translateUi("Still uncertain. Check the physical printer before another retry."))
    else toast.error(result?.error ?? translateUi("Printer unavailable"))
  }

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label={translateUi("Print queue")}>
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-[var(--radius-xl)] bg-[var(--color-bg-base)] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold">{translateUi("Print queue")}</h2><p className="text-xs text-[var(--color-text-muted)]">{translateUi("Kitchen tickets are never automatically retried when delivery is uncertain.")}</p></div>
          <div className="flex gap-2">
            {jobs.length > 0 && <Button variant="secondary" size="sm" onClick={() => { if (window.confirm(translateUi("Clear every pending and uncertain print job?"))) void clearPrintQueue() }} aria-label={translateUi("Clear print queue")}><Trash2 className="h-4 w-4" />{translateUi("Clear queue")}</Button>}
            <Button variant="secondary" size="sm" onClick={onClose} aria-label={translateUi("Close print queue")}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        {jobs.length === 0 ? (
          <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-4 text-sm text-green-400"><Check className="mr-2 inline h-4 w-4" />{translateUi("All print jobs are confirmed.")}</div>
        ) : (
          <div className="space-y-2">
            {jobs.map((job) => {
              const order = (job.payload as any)?.order
              const uncertain = job.status === 'uncertain'
              return <div key={job.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${uncertain ? 'bg-amber-500/15 text-amber-400' : job.status === 'failed' ? 'bg-red-500/15 text-red-400' : 'bg-blue-500/15 text-blue-400'}`}>
                  {uncertain ? <AlertTriangle className="h-5 w-5" /> : <Printer className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold capitalize">{job.kind} {" "}{translateUi("ticket · Order #")}{order?.orderLabel ?? order?.orderNumber ?? '?'}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">{job.status.replace('_', ' ')} · {job.attempts} {" "}{translateUi("attempt")}{job.attempts === 1 ? '' : 's'}{job.error ? ` · ${job.error}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  {uncertain && <Button variant="secondary" size="sm" onClick={() => void confirmReceiptJob(job.id)}>{translateUi("Confirm printed")}</Button>}
                  <Button variant="secondary" size="sm" disabled={job.status === 'printing'} onClick={() => void retry(job.id, uncertain && job.kind === 'kitchen')}><RefreshCw className="h-4 w-4" />{translateUi("Retry")}</Button>
                </div>
              </div>
            })}
          </div>
        )}
      </div>
    </div>
  )
}
