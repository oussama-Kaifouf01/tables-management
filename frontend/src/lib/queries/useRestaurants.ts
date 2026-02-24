import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut } from '@/lib/strapi'
import { toast } from 'sonner'

export interface Restaurant {
  id: number
  documentId: string
  bookosId: string
  name: string
  slug: string
  email?: string
  phone?: string
  languageCode?: string
  address?: {
    address1?: string
    address2?: string
    address3?: string
    city?: string
    postalCode?: number
    countryCode?: string
    country?: string
  }
}

export function useRestaurants() {
  return useQuery({
    queryKey: ['restaurants'],
    queryFn: () => strapiGet<Restaurant[]>('/api/restaurants', { populate: { address: true } }),
    staleTime: 10 * 60_000,
  })
}

export function useCreateRestaurant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Restaurant> & { bookosId: string; name: string }) =>
      strapiPost<Restaurant>('/api/restaurants', { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      toast.success('Restaurant created')
    },
    onError: () => toast.error('Failed to create restaurant'),
  })
}

export function useUpdateRestaurant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: { id: number } & Partial<Restaurant>) =>
      strapiPut<Restaurant>(`/api/restaurants/${id}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      toast.success('Restaurant updated')
    },
    onError: () => toast.error('Failed to update restaurant'),
  })
}
