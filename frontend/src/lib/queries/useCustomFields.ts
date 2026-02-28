import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { CustomField, ChoiceOption } from '@/lib/types/customField'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'

export function useCustomFields() {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['customFields', restaurantId],
    queryFn: () =>
      strapiGet<CustomField[]>('/api/custom-fields', {
        filters: { restaurant: { documentId: { $eq: restaurantId } } },
        populate: { choiceOptions: true, openingHours: true },
        sort: ['sortIndex:asc'],
        pagination: { pageSize: 100 },
      }),
    enabled: !!restaurantId,
    staleTime: 10 * 60_000,
  })
}

export function useCreateCustomField() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<CustomField>) => {
      const restaurantId = useAppStore.getState().restaurantId
      return strapiPost<CustomField>('/api/custom-fields', {
        data: { ...data, restaurant: restaurantId },
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Custom field created')
    },
    onError: () => toast.error('Failed to create field'),
  })
}

export function useUpdateCustomField() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<CustomField>) =>
      strapiPut<CustomField>(`/api/custom-fields/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Custom field updated')
    },
    onError: () => toast.error('Failed to update field'),
  })
}

export function useDeleteCustomField() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/custom-fields/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Custom field deleted')
    },
    onError: () => toast.error('Failed to delete field'),
  })
}

export function useCreateChoiceOption() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<ChoiceOption> & { customField: number }) =>
      strapiPost<ChoiceOption>('/api/choice-options', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Option added')
    },
    onError: () => toast.error('Failed to add option'),
  })
}

export function useDeleteChoiceOption() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiDelete(`/api/choice-options/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Option removed')
    },
    onError: () => toast.error('Failed to remove option'),
  })
}
