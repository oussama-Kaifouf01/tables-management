import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { OpeningHour } from '@/lib/types/openingHour'
import { toast } from 'sonner'

export function useOpeningHours() {
  return useQuery({
    queryKey: ['openingHours'],
    queryFn: () =>
      strapiGet<OpeningHour[]>('/api/opening-hours', {
        populate: { areas: true },
        pagination: { pageSize: 100 },
        sort: ['day:asc', 'open:asc'],
      }),
    staleTime: 10 * 60_000,
  })
}

export function useCreateOpeningHour() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<OpeningHour>) =>
      strapiPost<OpeningHour>('/api/opening-hours', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['openingHours'] })
      toast.success('Opening hour created')
    },
    onError: () => toast.error('Failed to create opening hour'),
  })
}

export function useUpdateOpeningHour() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Partial<OpeningHour>) =>
      strapiPut<OpeningHour>(`/api/opening-hours/${id}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['openingHours'] })
      toast.success('Opening hour updated')
    },
    onError: () => toast.error('Failed to update opening hour'),
  })
}

export function useDeleteOpeningHour() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => strapiDelete(`/api/opening-hours/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['openingHours'] })
      toast.success('Opening hour deleted')
    },
    onError: () => toast.error('Failed to delete opening hour'),
  })
}
