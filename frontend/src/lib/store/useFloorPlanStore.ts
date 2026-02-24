import { create } from 'zustand'

interface FloorPlanStore {
  positions: Record<string, { x: number; y: number }>
  selectedTableId: string | null
  snapToGrid: boolean
  gridSize: number
  zoom: number
  mode: 'layout' | 'live'
  dirtyIds: Set<string>

  setPosition: (id: string, pos: { x: number; y: number }) => void
  selectTable: (id: string | null) => void
  toggleSnap: () => void
  setZoom: (z: number) => void
  setMode: (m: 'layout' | 'live') => void
  markDirty: (id: string) => void
  clearDirty: () => void
  initPositions: (positions: Record<string, { x: number; y: number }>) => void
}

export const useFloorPlanStore = create<FloorPlanStore>((set) => ({
  positions: {},
  selectedTableId: null,
  snapToGrid: true,
  gridSize: 16,
  zoom: 1,
  mode: 'live',
  dirtyIds: new Set(),

  setPosition: (id, pos) =>
    set((state) => {
      const snapped = state.snapToGrid
        ? { x: Math.round(pos.x / state.gridSize) * state.gridSize, y: Math.round(pos.y / state.gridSize) * state.gridSize }
        : pos
      return {
        positions: { ...state.positions, [id]: snapped },
        dirtyIds: new Set(state.dirtyIds).add(id),
      }
    }),

  selectTable: (id) => set({ selectedTableId: id }),
  toggleSnap: () => set((state) => ({ snapToGrid: !state.snapToGrid })),
  setZoom: (z) => set({ zoom: Math.max(0.25, Math.min(2, z)) }),
  setMode: (m) => set({ mode: m }),
  markDirty: (id) => set((state) => ({ dirtyIds: new Set(state.dirtyIds).add(id) })),
  clearDirty: () => set({ dirtyIds: new Set() }),
  initPositions: (positions) => set({ positions }),
}))
