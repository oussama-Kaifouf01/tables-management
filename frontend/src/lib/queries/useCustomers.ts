import { useQuery } from '@tanstack/react-query'
import { strapiGet } from '@/lib/strapi'
import type { Customer } from '@/lib/types/customer'
import { useAppStore } from '@/lib/store/useAppStore'

export function useCustomers(search?: string, page = 1) {
  const restaurantId = useAppStore((s) => s.restaurantId)
  return useQuery({
    queryKey: ['customers', restaurantId, search, page],
    queryFn: () => {
      const params: Record<string, unknown> = {
        pagination: { page, pageSize: 30 },
        sort: ['name:asc'],
      }
      const filtersObj: Record<string, unknown> = {
        restaurant: { documentId: { $eq: restaurantId } },
      }
      if (search) {
        filtersObj['$or'] = [{ name: { $containsi: search } }]
      }
      params['filters'] = filtersObj
      return strapiGet<Customer[]>('/api/customers', params)
    },
    enabled: !!restaurantId,
    staleTime: 2 * 60_000,
  })
}
