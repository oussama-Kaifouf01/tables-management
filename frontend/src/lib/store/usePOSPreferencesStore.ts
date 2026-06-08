import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface POSPreferencesStore {
  coversEnabled: boolean
  setCoversEnabled: (enabled: boolean) => void
}

export const usePOSPreferencesStore = create<POSPreferencesStore>()(
  persist(
    (set) => ({
      coversEnabled: true,
      setCoversEnabled: (coversEnabled) => set({ coversEnabled }),
    }),
    {
      name: 'pos-preferences-store',
      partialize: (state) => ({ coversEnabled: state.coversEnabled }),
    },
  ),
)
