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
  onboardingCompleted: boolean
  featureSheAnswers?: boolean
  featureCustomerPage?: boolean
  featurePOS?: boolean
  elevenlabsAgentId?: string
  elevenlabsPhoneNumberId?: string
  sheAnswersPhoneNumber?: string
  elevenlabsKnowledgeBaseId?: string
  address?: {
    address1?: string
    address2?: string
    address3?: string
    city?: string
    postalCode?: string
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

export function useMyRestaurant() {
  return useQuery({
    queryKey: ['my-restaurant'],
    queryFn: () => strapiGet<Restaurant[]>('/api/restaurants/me', { populate: { address: true } }),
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
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
      toast.success('Restaurant created')
    },
    onError: () => toast.error('Failed to create restaurant'),
  })
}

export function useUpdateRestaurant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, ...data }: { documentId: string } & Partial<Restaurant>) =>
      strapiPut<Restaurant>(`/api/restaurants/${documentId}`, { data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurants'] })
      qc.invalidateQueries({ queryKey: ['my-restaurant'] })
    },
    onError: () => toast.error('Failed to update restaurant'),
  })
}
