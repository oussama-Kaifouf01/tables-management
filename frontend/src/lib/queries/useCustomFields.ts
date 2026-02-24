import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import type { CustomField, ChoiceOption } from '@/lib/types/customField'
import { toast } from 'sonner'

export function useCustomFields() {
  return useQuery({
    queryKey: ['customFields'],
    queryFn: () =>
      strapiGet<CustomField[]>('/api/custom-fields', {
        populate: { choiceOptions: true, openingHours: true },
        sort: ['sortIndex:asc'],
        pagination: { pageSize: 100 },
      }),
    staleTime: 10 * 60_000,
  })
}

export function useCreateCustomField() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<CustomField>) =>
      strapiPost<CustomField>('/api/custom-fields', { data }),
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
    mutationFn: ({ id, ...data }: { id: number } & Partial<CustomField>) =>
      strapiPut<CustomField>(`/api/custom-fields/${id}`, { data }),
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
    mutationFn: (id: number) => strapiDelete(`/api/custom-fields/${id}`),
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
    mutationFn: (id: number) => strapiDelete(`/api/choice-options/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customFields'] })
      toast.success('Option removed')
    },
    onError: () => toast.error('Failed to remove option'),
  })
}
