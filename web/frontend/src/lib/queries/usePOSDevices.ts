import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost, strapiPut } from '@/lib/strapi'
import { useAppStore } from '@/lib/store/useAppStore'

export interface POSDevice {
  documentId: string
  deviceId: string
  deviceName: string
  posType: string
  platform: 'web' | 'windows' | 'android' | 'ios'
  status: 'active' | 'disabled' | 'revoked'
  station: string | null
  sequencePrefix?: string | null
  permissions: string[]
  lastSeenAt: string | null
  createdAt: string
  restaurant: { documentId: string; name: string } | null
}

export function usePOSDevices(enabled = true) {
  const restaurantId = useAppStore((state) => state.restaurantId)
  return useQuery({
    queryKey: ['pos-devices', restaurantId],
    queryFn: () => strapiGet<POSDevice[]>('/api/pos-devices', { restaurantId }),
    enabled: enabled && !!restaurantId,
    staleTime: 10_000,
  })
}

export function useRevokePOSDevice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiPost(`/api/pos-devices/${documentId}/revoke`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useSetPOSDeviceStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, status }: { documentId: string; status: 'active' | 'disabled' }) =>
      strapiPut(`/api/pos-devices/${documentId}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}
