import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNetworkStore } from '@/lib/store/useNetworkStore'
import { useAppStore } from '@/lib/store/useAppStore'
import { syncService } from '@/lib/sync/SyncService'
import { runInitialSync } from '@/lib/db/initialSync'
import { useSyncProgressStore } from '@/lib/store/useSyncProgressStore'

export function useSyncEngine() {
  const queryClient = useQueryClient()
  const setOnline = useNetworkStore((s) => s.setOnline)
  const { start, setProgress, done } = useSyncProgressStore()

  useEffect(() => {
    let stopped = false

    const drainQueue = async () => {
      if (stopped || !navigator.onLine) return
      try {
        await syncService.processQueue(queryClient)
      } catch (error) {
        // A failed drain must remain silent and durable. The interval, focus,
        // visibility, or next online event will retry the same queued writes.
        console.warn('Background sync will retry:', error)
      }
    }

    const handleOnline = async () => {
      setOnline(true)
      // Drain any queued offline writes
      await drainQueue()
      // Re-sync all data to pick up changes made by other devices
      const restaurantId = useAppStore.getState().restaurantId
      if (restaurantId) {
        start()
        runInitialSync(restaurantId, setProgress)
          .then(() => Promise.all([
            queryClient.refetchQueries({ queryKey: ['pos-report-eod'], type: 'all' }),
            queryClient.refetchQueries({ queryKey: ['pos-report-items'], type: 'all' }),
            queryClient.refetchQueries({ queryKey: ['pos-report-daily'], type: 'all' }),
            queryClient.refetchQueries({ queryKey: ['pos-day-session'], type: 'all' }),
          ]))
          .catch(console.error)
          .finally(done)
      }
    }
    const handleOffline = () => setOnline(false)
    const handleFocus = () => { void drainQueue() }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void drainQueue()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibility)
    // navigator.onLine only describes the network interface; it does not emit
    // another event when an API outage, deployment, or transient request error
    // clears. Periodically drain the durable queue so temp POS orders cannot be
    // stranded forever while the browser continues to report "online".
    const retryInterval = window.setInterval(() => { void drainQueue() }, 15_000)
    if (navigator.onLine) void handleOnline()
    else handleOffline()
    return () => {
      stopped = true
      window.clearInterval(retryInterval)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [queryClient, setOnline, start, setProgress, done])
}
