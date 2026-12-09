import { translateUi } from '@/lib/uiTranslation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import { db } from '@/lib/db/database'
import type { CustomField, ChoiceOption } from '@/lib/types/customField'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'

function wrapList<T>(data: T[] | undefined) {
  return {
    data: data !== undefined ? { data, meta: { pagination: { total: data.length, page: 1, pageSize: data.length, pageCount: 1 } } } : undefined,
    isLoading: data === undefined,
  }
}

export function useCustomFields() {
  const data = useLiveQuery(() => db.customFields.toArray())
  return wrapList(data)
}

export function useCreateCustomField() {
  return useMutation({
    mutationFn: async (data: Partial<CustomField>) => {
      const restaurantId = useAppStore.getState().restaurantId
      const resp = await strapiPost<CustomField>('/api/custom-fields', {
        data: { ...data, restaurant: restaurantId },
      })
      const cf = (resp as any).data ?? resp
      if (cf?.documentId) await db.customFields.put(cf)
      return resp
    },
    onSuccess: () => toast.success(translateUi("Custom field created")),
    onError: () => toast.error(translateUi("Failed to create field")),
  })
}

export function useUpdateCustomField() {
  return useMutation({
    mutationFn: async ({ documentId, ...data }: { documentId: string } & Partial<CustomField>) => {
      const resp = await strapiPut<CustomField>(`/api/custom-fields/${documentId}`, { data })
      const cf = (resp as any).data ?? resp
      if (cf?.documentId) await db.customFields.put(cf)
      return resp
    },
    onSuccess: () => toast.success(translateUi("Custom field updated")),
    onError: () => toast.error(translateUi("Failed to update field")),
  })
}

export function useDeleteCustomField() {
  return useMutation({
    mutationFn: async (documentId: string) => {
      const result = await strapiDelete(`/api/custom-fields/${documentId}`)
      await db.customFields.delete(documentId)
      return result
    },
    onSuccess: () => toast.success(translateUi("Custom field deleted")),
    onError: () => toast.error(translateUi("Failed to delete field")),
  })
}

export function useCreateChoiceOption() {
  // Choice options are nested inside custom fields — re-run initial sync after mutation
  // to keep Dexie up to date (no dedicated Dexie table for choice options)
  return useMutation({
    mutationFn: async (data: Partial<ChoiceOption> & { customField: number }) => {
      const resp = await strapiPost<ChoiceOption>('/api/choice-options', { data })
      const option = ((resp as any)?.data ?? resp) as ChoiceOption
      const fields = await db.customFields.toArray()
      const field = fields.find((f) => f.id === data.customField)
      if (field && option?.documentId) {
        await db.customFields.put({
          ...field,
          choiceOptions: [
            ...(field.choiceOptions ?? []).filter((o) => o.documentId !== option.documentId),
            option,
          ],
        })
      }
      return resp
    },
    onSuccess: () => toast.success(translateUi("Option added")),
    onError: () => toast.error(translateUi("Failed to add option")),
  })
}

export function useDeleteChoiceOption() {
  return useMutation({
    mutationFn: async (documentId: string) => {
      const result = await strapiDelete(`/api/choice-options/${documentId}`)
      const fields = await db.customFields.toArray()
      const field = fields.find((f) => f.choiceOptions?.some((o) => o.documentId === documentId))
      if (field) {
        await db.customFields.put({
          ...field,
          choiceOptions: (field.choiceOptions ?? []).filter((o) => o.documentId !== documentId),
        })
      }
      return result
    },
    onSuccess: () => toast.success(translateUi("Option removed")),
    onError: () => toast.error(translateUi("Failed to remove option")),
  })
}
