import { useMutation } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { strapiPost, strapiPut, strapiDelete } from '@/lib/strapi'
import { db } from '@/lib/db/database'
import type { OpeningHour } from '@/lib/types/openingHour'
import { useAppStore } from '@/lib/store/useAppStore'
import { toast } from 'sonner'

function wrapList<T>(data: T[] | undefined) {
  return {
    data: data !== undefined ? { data, meta: { pagination: { total: data.length, page: 1, pageSize: data.length, pageCount: 1 } } } : undefined,
    isLoading: data === undefined,
  }
}

export function useOpeningHours() {
  const data = useLiveQuery(() => db.openingHours.toArray())
  return wrapList(data)
}

export function useCreateOpeningHour() {
  return useMutation({
    mutationFn: async (data: Partial<OpeningHour>) => {
      const restaurantId = useAppStore.getState().restaurantId
      const resp = await strapiPost<OpeningHour>('/api/opening-hours', {
        data: { ...data, restaurant: restaurantId },
      })
      const oh = (resp as any).data ?? resp
      if (oh?.documentId) await db.openingHours.put(oh)
      return resp
    },
    onSuccess: () => toast.success('Opening hour created'),
    onError: () => toast.error('Failed to create opening hour'),
  })
}

export function useUpdateOpeningHour() {
  return useMutation({
    mutationFn: async ({ documentId, ...data }: { documentId: string } & Partial<OpeningHour>) => {
      const resp = await strapiPut<OpeningHour>(`/api/opening-hours/${documentId}`, { data })
      const oh = (resp as any).data ?? resp
      if (oh?.documentId) await db.openingHours.put(oh)
      return resp
    },
    onSuccess: () => toast.success('Opening hour updated'),
    onError: () => toast.error('Failed to update opening hour'),
  })
}

export function useDeleteOpeningHour() {
  return useMutation({
    mutationFn: async (documentId: string) => {
      const result = await strapiDelete(`/api/opening-hours/${documentId}`)
      await db.openingHours.delete(documentId)
      return result
    },
    onSuccess: () => toast.success('Opening hour deleted'),
    onError: () => toast.error('Failed to delete opening hour'),
  })
}
