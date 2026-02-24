import { useQuery } from '@tanstack/react-query'
import { strapiGet } from '@/lib/strapi'
import type { Customer } from '@/lib/types/customer'

export function useCustomers(search?: string, page = 1) {
  return useQuery({
    queryKey: ['customers', search, page],
    queryFn: () => {
      const params: Record<string, unknown> = {
        pagination: { page, pageSize: 30 },
        sort: ['name:asc'],
      }
      if (search) {
        params['filters'] = {
          $or: [
            { name: { $containsi: search } },
          ],
        }
      }
      return strapiGet<Customer[]>('/api/customers', params)
    },
    staleTime: 2 * 60_000,
  })
}
