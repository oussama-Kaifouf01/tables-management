import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { strapiGet, strapiPost } from '@/lib/strapi'
import { useAppStore } from '@/lib/store/useAppStore'

export interface POSDevice {
  documentId: string
  deviceId: string | null
  deviceName: string
  posType: string
  platform: 'web' | 'windows' | 'android' | 'ios'
  status: 'unlinked' | 'active' | 'disabled' | 'revoked' | 'deleted'
  station: string | null
  sequencePrefix?: string | null
  slotSettings?: { intervalMinutes: number; defaultCapacity: number; startTime: string; endTime: string; allowOverbooking?: boolean; externalOrderHandling?: 'automatic' | 'manual'; capacityOverrides?: Record<string, number>; capacityMode?: 'orders' | 'weighted_items'; capacityUnitLabel?: string; defaultItemWeight?: number; itemWeights?: Record<string, number>; variantWeights?: Record<string, number> } | null
  printerConfig?: { provider: 'sunmi_nt311_cloud'; model: 'NT311'; serialNumber: string; enabled: boolean } | null
  permissions: string[]
  cashierPermissions?: string[]
  cashierAccessVersion?: number
  visibleOrderLimit?: number
  trackCovers?: boolean
  expenseCategories?: string[]
  staffAccess?: Array<{ id: string; name: string; role: string; enabled: boolean; hasCode: boolean; hasBadge: boolean }>
  lastSeenAt: string | null
  deletedAt?: string | null
  statusBeforeDeletion?: string | null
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

export function useCreatePOSDevice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { deviceName: string; posType: string; station?: string; slotSettings?: POSDevice['slotSettings'] }) => strapiPost<POSDevice>('/api/pos-devices', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useUpdatePOSSlotSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, slotSettings }: { documentId: string; slotSettings: NonNullable<POSDevice['slotSettings']> }) => strapiPost(`/api/pos-devices/${documentId}/slot-settings`, slotSettings),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useUpdatePOSPrinterConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, serialNumber, enabled = true }: { documentId: string; serialNumber: string; enabled?: boolean }) => strapiPost(`/api/pos-devices/${documentId}/printer-config`, { serialNumber, enabled }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useUpdatePOSAccess() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, permissions, visibleOrderLimit, trackCovers, expenseCategories, staff }: { documentId: string; permissions: string[]; visibleOrderLimit: number; trackCovers: boolean; expenseCategories: string[]; staff: Array<{ id: string; name: string; role: string; enabled: boolean; code?: string; badgeId?: string }> }) => strapiPost(`/api/pos-devices/${documentId}/access`, { permissions, visibleOrderLimit, trackCovers, expenseCategories, staff }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useRemotePrintPOSExpenses() {
  return useMutation({ mutationFn: (documentId: string) => strapiPost<{ commandId: string; queued: boolean; expenseCount: number }>(`/api/pos-devices/${documentId}/commands/print-expenses`, {}) })
}

export function useLinkPOSDevice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, code }: { documentId: string; code: string }) =>
      strapiPost('/api/pos-device-enrollment/approve', { posDeviceDocumentId: documentId, code }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useSetPOSDeviceStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ documentId, status }: { documentId: string; status: 'active' | 'disabled' }) =>
      strapiPost(`/api/pos-devices/${documentId}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

function usePOSDeviceAction(action: 'trash' | 'restore') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string) => strapiPost(`/api/pos-devices/${documentId}/${action}`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-devices'] }),
  })
}

export function useTrashPOSDevice() {
  return usePOSDeviceAction('trash')
}

export function useRestorePOSDevice() {
  return usePOSDeviceAction('restore')
}
