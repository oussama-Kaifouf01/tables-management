import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getSocket } from '@/lib/socket'
import { useNotificationStore } from '@/lib/store/useNotificationStore'
import { playNotificationSound } from '@/lib/notificationSound'

export function useRealtimeSync() {
  const qc = useQueryClient()
  const addNotification = useNotificationStore((s) => s.addNotification)

  useEffect(() => {
    const socket = getSocket()

    // Request browser notification permission (requires a prior user gesture — this satisfies it)
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }

    const onBookingsChanged = () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['floorPlanLayouts'] })
    }

    const onBookingNew = (data: {
      guestName: string
      date: string
      time: string
      people: number
      documentId: string
    }) => {
      // Refresh data
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['floorPlanLayouts'] })

      // Bell badge
      addNotification(data)

      // Chime
      playNotificationSound()

      // Browser notification
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('New booking request', {
          body: `${data.guestName} · ${data.people} ${data.people === 1 ? 'person' : 'people'} · ${data.time}`,
          icon: '/favicon.ico',
          tag: data.documentId,
        })
      }
    }

    socket.on('bookings:changed', onBookingsChanged)
    socket.on('booking:new', onBookingNew)
    socket.io.on('reconnect', onBookingsChanged)

    return () => {
      socket.off('bookings:changed', onBookingsChanged)
      socket.off('booking:new', onBookingNew)
      socket.io.off('reconnect', onBookingsChanged)
    }
  }, [qc, addNotification])
}
