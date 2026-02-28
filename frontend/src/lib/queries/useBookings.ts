import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { Booking, BookingFilters, BookingStatus } from '@/lib/types/booking'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'
import { format } from 'date-fns'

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
    staleTime: 30_000,
    refetchInterval: 30_000,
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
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
      const prev = qc.getQueriesData({ queryKey: ['bookings'] })
      qc.setQueriesData({ queryKey: ['bookings'] }, (old: unknown) => {
        if (!old || typeof old !== 'object') return old
        const typed = old as { data: Booking[]; meta: unknown }
        if (!Array.isArray(typed.data)) return old
        return {
          ...typed,
          data: typed.data.map((b: Booking) => (b.documentId === documentId ? { ...b, status } : b)),
        }
      })
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        for (const [key, data] of ctx.prev) {
          qc.setQueryData(key, data)
        }
      }
      toast.error('Failed to update status')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['bookings'] }),
    onSuccess: () => toast.success('Status updated'),
  })
}

export function useDeleteBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/bookings/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      toast.success('Booking deleted')
    },
    onError: () => toast.error('Failed to delete booking'),
  })
}
