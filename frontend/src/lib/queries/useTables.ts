import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPut, strapiPost, strapiDelete } from '@/lib/strapi'
import type { Table, TableCombination } from '@/lib/types/table'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'
import { format } from 'date-fns'

export function useTables() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['tables', restaurantId],
    queryFn: () =>
      strapiGet<Table[]>('/api/tables', {
        populate: { area: true, tableCombinations: { populate: { tables: true } } },
        filters: {
          deleted: { $eq: false },
          area: { restaurant: { documentId: { $eq: restaurantId } } },
        },
        pagination: { pageSize: 200 },
        sort: ['name:asc'],
      }),
    enabled: !!restaurantId,
    staleTime: 5 * 60_000,
  })
}

export function useUpdateTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<Table>) =>
      strapiPut<Table>(`/api/tables/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Table updated')
    },
    onError: () => toast.error('Failed to update table'),
  })
}

export function useCreateTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Table>) => strapiPost<Table>('/api/tables', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Table created')
    },
    onError: () => toast.error('Failed to create table'),
  })
}

export function useSoftDeleteTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, documentId }: { id: number; documentId: string }) => {
      const today = format(new Date(), 'yyyy-MM-dd')
      const check = await strapiGet<any[]>('/api/bookings', {
        filters: {
          date: { $gte: today },
          bookingTables: { table: { id: { $eq: id } } },
        },
        pagination: { pageSize: 1 },
      })
      const count = (check as any)?.meta?.pagination?.total ?? (check as any)?.data?.length ?? 0
      if (count > 0) {
        throw new Error(`This table has ${count} upcoming booking(s) and cannot be deleted.`)
      }
      return strapiPut(`/api/tables/${documentId}`, { data: { deleted: true } })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Table deleted')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to delete table'),
  })
}

export function useBatchUpdateTablePositions() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (updates: Array<{ documentId: string; metadata: { posX: number; posY: number; rotation: number } }>) =>
      Promise.all(updates.map(({ documentId, metadata }) => strapiPut(`/api/tables/${documentId}`, { data: { metadata } }))),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] })
      toast.success('Layout saved')
    },
    onError: () => toast.error('Failed to save layout — your changes are still pending, click Save to retry'),
  })
}

export function useTableCombinations() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['tableCombinations', restaurantId],
    queryFn: () =>
      strapiGet<TableCombination[]>('/api/table-combinations', {
        filters: { area: { restaurant: { documentId: { $eq: restaurantId } } } },
        populate: { tables: true, area: true },
        pagination: { pageSize: 100 },
      }),
    enabled: !!restaurantId,
    staleTime: 5 * 60_000,
  })
}

export function useCreateTableCombination() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; tables: number[]; area: number; bookosId: string; seatsMin: number; seatsMax: number; bookable: boolean; bookableOnline: boolean; bookingPriority: number }) =>
      strapiPost<TableCombination>('/api/table-combinations', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tableCombinations'] })
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Tables combined')
    },
    onError: () => toast.error('Failed to combine tables'),
  })
}

export function useUpdateTableCombination() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string; name?: string; seatsMin?: number; seatsMax?: number; tables?: number[] }) =>
      strapiPut<TableCombination>(`/api/table-combinations/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tableCombinations'] })
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Combination updated')
    },
    onError: () => toast.error('Failed to update combination'),
  })
}

export function useDeleteTableCombination() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/table-combinations/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tableCombinations'] })
      qc.invalidateQueries({ queryKey: ['tables'] })
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Combination removed')
    },
    onError: () => toast.error('Failed to remove combination'),
  })
}
