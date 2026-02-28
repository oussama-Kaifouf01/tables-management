import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { Area } from '@/lib/types/area'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'
import { format } from 'date-fns'

export function useAreas() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['areas', restaurantId],
    queryFn: () =>
      strapiGet<Area[]>('/api/areas', {
        filters: { restaurant: { documentId: { $eq: restaurantId } } },
        populate: {
          tables: {
            filters: { deleted: { $eq: false } },
            populate: '*',
          },
          tableCombinations: { populate: { tables: true } },
        },
        pagination: { pageSize: 50 },
        sort: ['name:asc'],
      }),
    enabled: !!restaurantId,
    staleTime: 5 * 60_000,
  })
}

export function useCreateArea() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Area>) => {
      const restaurantId = useAppStore.getState().restaurantId
      return strapiPost<Area>('/api/areas', { data: { ...data, restaurant: restaurantId } })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Area created')
    },
    onError: () => toast.error('Failed to create area'),
  })
}

export function useUpdateArea() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<Area>) =>
      strapiPut<Area>(`/api/areas/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Area updated')
    },
    onError: () => toast.error('Failed to update area'),
  })
}

export function useDeleteArea() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, documentId }: { id: number; documentId: string }) => {
      const today = format(new Date(), 'yyyy-MM-dd')
      const check = await strapiGet<any[]>('/api/bookings', {
        filters: {
          date: { $gte: today },
          bookingTables: { table: { area: { id: { $eq: id } } } },
        },
        pagination: { pageSize: 1 },
      })
      const count = (check as any)?.meta?.pagination?.total ?? (check as any)?.data?.length ?? 0
      if (count > 0) {
        throw new Error(`This area has tables with ${count} upcoming booking(s) and cannot be deleted.`)
      }
      return strapiDelete(`/api/areas/${documentId}`)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['areas'] })
      qc.invalidateQueries({ queryKey: ['tables'] })
      toast.success('Area deleted')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to delete area'),
  })
}
