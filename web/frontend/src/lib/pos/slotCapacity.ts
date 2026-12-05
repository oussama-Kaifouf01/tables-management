import type { POSOrder, POSOrderItem } from '@/lib/types/pos'

export type SlotCapacitySettings = {
  capacityMode?: 'orders' | 'weighted_items'
  capacityUnitLabel?: string
  defaultItemWeight?: number
  itemWeights?: Record<string, number>
  variantWeights?: Record<string, number>
}

export function slotItemWeight(item: Pick<POSOrderItem, 'menuItem' | 'variant'>, settings: SlotCapacitySettings) {
  const variantWeight = item.variant?.documentId ? settings.variantWeights?.[item.variant.documentId] : undefined
  const itemWeight = item.menuItem?.documentId ? settings.itemWeights?.[item.menuItem.documentId] : undefined
  return Math.max(0, Number(variantWeight ?? itemWeight ?? settings.defaultItemWeight ?? 0) || 0)
}

export function slotOrderWeight(order: Pick<POSOrder, 'orderItems'>, settings: SlotCapacitySettings) {
  return (order.orderItems ?? [])
    .filter((item) => item.status !== 'voided')
    .reduce((total, item) => total + slotItemWeight(item, settings) * Math.max(1, Number(item.quantity) || 1), 0)
}

export function formatCapacity(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}
