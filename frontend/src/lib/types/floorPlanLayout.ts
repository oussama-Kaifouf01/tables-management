export interface FloorPlanLayout {
  id: number
  documentId: string
  name: string
  date: string | null       // YYYY-MM-DD; null = default layout
  startTime: string | null  // HH:MM; null = all-day
  endTime: string | null
  positions: Record<string, { posX: number; posY: number; rotation: number }> | null
  disabledCombinations: string[] | null  // documentIds of combos suppressed for this layout
  localCombinations: Array<{            // combos that exist only for this date layout
    tableDocumentIds: string[]
    name: string
    seatsMin: number
    seatsMax: number
  }> | null
  createdAt: string
  updatedAt: string
}
