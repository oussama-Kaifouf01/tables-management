import type { Area } from './area'

export interface TableMetadata {
  posX: number
  posY: number
  rotation: number
}

export type TableType = 'single' | 'combined'

export type TableState = 'available' | 'occupied' | 'reserved' | 'waitlist' | 'not_bookable'

export interface Table {
  id: number
  bookosId: string
  name: string
  seatsMin: number
  seatsMax: number
  bookable: boolean
  bookableOnline: boolean
  bookingPriority: number
  type: TableType
  internalNote?: string
  deleted: boolean
  metadata?: TableMetadata
  area?: Area
  createdAt: string
  updatedAt: string
}

export interface TableCombination {
  id: number
  bookosId: string
  name: string
  seatsMin: number
  seatsMax: number
  bookable: boolean
  bookableOnline: boolean
  bookingPriority: number
  internalNote?: string
  tables?: Table[]
  area?: Area
}
