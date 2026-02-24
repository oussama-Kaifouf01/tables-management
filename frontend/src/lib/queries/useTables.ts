import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPut, strapiPost } from '@/lib/strapi'
import type { Table } from '@/lib/types/table'
import { toast } from 'sonner'

export function useTables() {
  return useQuery({
    queryKey: ['tables'],
    queryFn: () =>
      strapiGet<Table[]>('/api/tables', {
        populate: { area: true },
        filters: { deleted: { $eq: false } },
        pagination: { pageSize: 200 },
        sort: ['name:asc'],
      }),
    staleTime: 5 * 60_000,
  })
}

export function useUpdateTable() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Partial<Table>) =>
      strapiPut<Table>(`/api/tables/${id}`, { data }),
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

export function useBatchUpdateTablePositions() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (updates: Array<{ id: number; metadata: { posX: number; posY: number; rotation: number } }>) =>
      Promise.all(updates.map(({ id, metadata }) => strapiPut(`/api/tables/${id}`, { data: { metadata } }))),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tables'] })
      toast.success('Layout saved')
    },
    onError: () => toast.error('Failed to save layout'),
  })
}
