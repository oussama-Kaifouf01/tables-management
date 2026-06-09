import type { Area } from '@/lib/types/area'

export { useAreas } from '@/lib/queries/useAreas'
export { useCreateBookingTable, useDeleteBookingTable } from '@/lib/queries/useBookingTables'
export { useOccupiedTableIds } from '@/lib/queries/useBookings'

export function findTableInAreas(areas: Area[], tableDocumentId: string) {
  for (const area of areas) {
    const table = area.tables?.find((candidate) => candidate.documentId === tableDocumentId)
    if (table) return { table, area }
  }
  return { table: null, area: null }
}
