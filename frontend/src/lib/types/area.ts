import type { Table, TableCombination } from './table'

export interface Area {
  id: number
  documentId: string
  bookosId: string
  name: string
  bookable: boolean
  bookableOnline: boolean
  bookingPriority: number
  internalNote?: string
  metadata?: { width?: number; height?: number } | null
  tables?: Table[]
  tableCombinations?: TableCombination[]
  createdAt: string
  updatedAt: string
}
