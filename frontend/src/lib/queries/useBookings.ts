import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { Booking, BookingFilters, BookingStatus } from '@/lib/types/booking'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { useMemo } from 'react'

function buildBookingParams(filters: BookingFilters, restaurantId: string | null) {
  const params: Record<string, unknown> = {
    populate: {
      guest: true,
      bookingTables: { populate: { table: true, areaSnapshot: true } },
      bookingCustomFields: { populate: { customField: true } },
      openingHour: true,
      comments: true,
    },
    sort: ['dateTime:asc'],
    pagination: {
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
    },
  }
  const filtersObj: Record<string, unknown> = {}
  if (restaurantId) filtersObj['restaurant'] = { documentId: { $eq: restaurantId } }
  if (filters.date) filtersObj['date'] = { $eq: filters.date }
  if (filters.dateFrom || filters.dateTo) {
    const range: Record<string, string> = {}
    if (filters.dateFrom) range['$gte'] = filters.dateFrom
    if (filters.dateTo) range['$lte'] = filters.dateTo
    filtersObj['date'] = range
  }
  if (filters.status?.length) filtersObj['status'] = { $in: filters.status }
  if (filters.source) filtersObj['source'] = { $eq: filters.source }
  if (filters.search) {
    filtersObj['$or'] = [
      { 'guest.name': { $containsi: filters.search } },
      { 'guest.email': { $containsi: filters.search } },
    ]
  }
  if (Object.keys(filtersObj).length) params['filters'] = filtersObj
  return params
}

export function useBookings(filters: BookingFilters) {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['bookings', restaurantId, filters],
    queryFn: () => strapiGet<Booking[]>('/api/bookings', buildBookingParams(filters, restaurantId)),
    enabled: !!restaurantId,
    staleTime: 10_000,
  })
}

export function useBooking(documentId: string) {
  return useQuery({
    queryKey: ['booking', documentId],
    queryFn: () =>
      strapiGet<Booking>(`/api/bookings/${documentId}`, {
        populate: {
          guest: true,
          bookingTables: { populate: { table: true, areaSnapshot: true } },
          bookingCustomFields: { populate: { customField: true } },
          openingHour: true,
          comments: { sort: ['createdAt:asc'] },
          guestFeedback: true,
        },
      }),
    enabled: !!documentId,
    staleTime: 30_000,
  })
}

export function useTodayBookings() {
  const today = format(new Date(), 'yyyy-MM-dd')
  return useBookings({ date: today })
}

export function useCreateBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Booking>) => {
      const restaurantId = useAppStore.getState().restaurantId
      return strapiPost<Booking>('/api/bookings', { data: { ...data, restaurant: restaurantId } })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['bookings-for-date'] })
      toast.success('Booking created')
    },
    onError: () => toast.error('Failed to create booking'),
  })
}

export function useUpdateBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<Booking>) =>
      strapiPut<Booking>(`/api/bookings/${documentId}`, { data }),
    onSuccess: (_data, { documentId }) => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['bookings-for-date'] })
      qc.invalidateQueries({ queryKey: ['booking', documentId] })
      toast.success('Booking updated')
    },
    onError: () => toast.error('Failed to update booking'),
  })
}

export function useUpdateBookingStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, status }: { documentId: string; status: BookingStatus }) =>
      strapiPut<Booking>(`/api/bookings/${documentId}`, { data: { status } }),
    onMutate: async ({ documentId, status }) => {
      await qc.cancelQueries({ queryKey: ['bookings'] })
      await qc.cancelQueries({ queryKey: ['booking', documentId] })
      const prev = qc.getQueriesData({ queryKey: ['bookings'] })
      const prevSingle = qc.getQueryData(['booking', documentId])
      qc.setQueriesData({ queryKey: ['bookings'] }, (old: unknown) => {
        if (!old || typeof old !== 'object') return old
        const typed = old as { data: Booking[]; meta: unknown }
        if (!Array.isArray(typed.data)) return old
        return {
          ...typed,
          data: typed.data.map((b: Booking) => (b.documentId === documentId ? { ...b, status } : b)),
        }
      })
      qc.setQueryData(['booking', documentId], (old: unknown) => {
        if (!old || typeof old !== 'object') return old
        const typed = old as { data: Booking }
        if (!typed.data) return old
        return { ...typed, data: { ...typed.data, status } }
      })
      return { prev, prevSingle }
    },
    onError: (_err, { documentId }, ctx) => {
      if (ctx?.prev) {
        for (const [key, data] of ctx.prev) {
          qc.setQueryData(key, data)
        }
      }
      if (ctx?.prevSingle) qc.setQueryData(['booking', documentId], ctx.prevSingle)
      toast.error('Failed to update status')
    },
    onSettled: (_data, _err, { documentId }) => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['bookings-for-date'] })
      qc.invalidateQueries({ queryKey: ['booking', documentId] })
    },
    onSuccess: () => toast.success('Status updated'),
  })
}

export function useDeleteBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/bookings/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['bookings-for-date'] })
      toast.success('Booking deleted')
    },
    onError: () => toast.error('Failed to delete booking'),
  })
}

// Returns a Set of table documentIds that are occupied during [time, time+duration) on date
export function useOccupiedTableIds(
  date: string,
  time: string,
  duration: number,
  excludeBookingDocId?: string,
) {
  const restaurantId = useAppStore((s) => s.restaurantId)

  const { data: resp } = useQuery({
    queryKey: ['bookings-for-date', restaurantId, date],
    queryFn: () =>
      strapiGet<Booking[]>('/api/bookings', {
        filters: {
          restaurant: { documentId: { $eq: restaurantId } },
          date: { $eq: date },
          status: { $notIn: ['canceled', 'no_show'] },
        },
        populate: { bookingTables: { populate: { table: true } } },
        pagination: { pageSize: 200 },
      }),
    enabled: !!restaurantId && !!date,
    staleTime: 0,
  })

  return useMemo(() => {
    const bookings = resp?.data ?? []
    const [h, m] = time.split(':').map(Number)
    const newStart = h * 60 + m
    const newEnd = newStart + duration
    const occupied = new Set<string>()

    for (const b of bookings) {
      if (excludeBookingDocId && b.documentId === excludeBookingDocId) continue
      if (!b.time) continue
      const [bh, bm] = b.time.split(':').map(Number)
      const bStart = bh * 60 + bm
      const bEnd = bStart + (b.duration ?? 90)
      if (newStart < bEnd && newEnd > bStart) {
        for (const bt of b.bookingTables ?? []) {
          if (bt.table?.documentId) occupied.add(bt.table.documentId)
        }
      }
    }
    return occupied
  }, [resp?.data, time, duration, excludeBookingDocId])
}
