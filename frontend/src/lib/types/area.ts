import type { Table, TableCombination } from './table'

export interface Area {
  id: number
  bookosId: string
  name: string
  bookable: boolean
  bookableOnline: boolean
  bookingPriority: number
  internalNote?: string
  tables?: Table[]
  tableCombinations?: TableCombination[]
  createdAt: string
  updatedAt: string
}
