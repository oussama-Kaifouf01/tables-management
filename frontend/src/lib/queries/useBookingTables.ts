import { useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiPost, strapiDelete } from '@/lib/strapi'
import type { Area } from '@/lib/types/area'
import type { Table } from '@/lib/types/table'
import { toast } from 'sonner'

interface CreateBookingTableInput {
  bookingDocumentId: string
  table: Table
  area: Area
}

export function useCreateBookingTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ bookingDocumentId, table, area }: CreateBookingTableInput) =>
      strapiPost('/api/booking-tables', {
        data: {
          booking: bookingDocumentId,
          table: table.documentId,
          name: table.name,
          seatsMin: table.seatsMin,
          seatsMax: table.seatsMax,
          areaSnapshot: {
            bookosId: area.bookosId,
            name: area.name,
            internalNote: area.internalNote ?? '',
            bookingPriority: area.bookingPriority,
          },
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bookings'] }),
    onError: (error: any) => {
      const msg =
        error?.response?.data?.error?.message ??
        error?.message ??
        'Failed to assign table'
      toast.error(msg)
    },
  })
}

export function useDeleteBookingTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/booking-tables/${documentId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bookings'] }),
  })
}
