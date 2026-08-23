import type { Area } from './area'

export interface SeatLayout {
  top: number
  bottom: number
  left: number
  right: number
}

export interface TableMetadata {
  posX: number
  posY: number
  rotation: number
  seatLayout?: SeatLayout
}

export type TableType = 'single' | 'combined'

export type TableShape = 'circle' | 'square' | 'rectangle'

export type TableState = 'available' | 'occupied' | 'reserved' | 'waitlist' | 'not_bookable'

export interface Table {
  id: number
  documentId: string
  bookosId: string
  name: string
  seatsMin: number
  seatsMax: number
  bookable: boolean
  combinable: boolean
  bookableOnline: boolean
  bookingPriority: number
  type: TableType
  shape?: TableShape
  internalNote?: string
  deleted: boolean
  metadata?: TableMetadata
  area?: Area
  createdAt: string
  updatedAt: string
}

export interface TableCombination {
  id: number
  documentId: string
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
