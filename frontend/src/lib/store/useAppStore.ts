import { create } from 'zustand'

interface AppStore {
  activeDate: Date
  restaurantId: number | null
  sidebarCollapsed: boolean

  setActiveDate: (d: Date) => void
  setRestaurantId: (id: number) => void
  toggleSidebar: () => void
}

export const useAppStore = create<AppStore>((set) => ({
  activeDate: new Date(),
  restaurantId: null,
  sidebarCollapsed: false,

  setActiveDate: (d) => set({ activeDate: d }),
  setRestaurantId: (id) => set({ restaurantId: id }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
}))
