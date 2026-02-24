import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut } from '@/lib/strapi'
import type { Area } from '@/lib/types/area'
import { toast } from 'sonner'

export function useAreas() {
  return useQuery({
    queryKey: ['areas'],
    queryFn: () =>
      strapiGet<Area[]>('/api/areas', {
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
    staleTime: 5 * 60_000,
  })
}

export function useCreateArea() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Area>) => strapiPost<Area>('/api/areas', { data }),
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
    mutationFn: ({ id, ...data }: { id: number } & Partial<Area>) =>
      strapiPut<Area>(`/api/areas/${id}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['areas'] })
      toast.success('Area updated')
    },
    onError: () => toast.error('Failed to update area'),
  })
}
