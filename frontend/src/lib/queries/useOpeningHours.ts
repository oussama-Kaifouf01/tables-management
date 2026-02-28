import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { OpeningHour } from '@/lib/types/openingHour'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'

export function useOpeningHours() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['openingHours', restaurantId],
    queryFn: () =>
      strapiGet<OpeningHour[]>('/api/opening-hours', {
        filters: { restaurant: { documentId: { $eq: restaurantId } } },
        populate: { areas: true },
        pagination: { pageSize: 100 },
        sort: ['day:asc', 'open:asc'],
      }),
    enabled: !!restaurantId,
    staleTime: 10 * 60_000,
  })
}

export function useCreateOpeningHour() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<OpeningHour>) => {
      const restaurantId = useAppStore.getState().restaurantId
      return strapiPost<OpeningHour>('/api/opening-hours', {
        data: { ...data, restaurant: restaurantId },
      })
    },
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
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<OpeningHour>) =>
      strapiPut<OpeningHour>(`/api/opening-hours/${documentId}`, { data }),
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
    mutationFn: (documentId: string) => strapiDelete(`/api/opening-hours/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['openingHours'] })
      toast.success('Opening hour deleted')
    },
    onError: () => toast.error('Failed to delete opening hour'),
  })
}
