import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ReceiverFilter = 'now' | 'scheduled' | 'all'
export interface ReceiverPreferences {
  language: string | null
  autoPrint: boolean
  kitchen: boolean
  customer: boolean
  extraCopies: number
  automaticCopies: boolean
  readyTime: boolean
  sound: boolean
  vibration: boolean
  pollSeconds: number
  openingQueue: ReceiverFilter
  transport: 'local' | 'cloud'
}
export const receiverDefaults: ReceiverPreferences = {
  language: null, autoPrint: true, kitchen: true, customer: true, extraCopies: 0, automaticCopies: false,
  readyTime: true, sound: true, vibration: true, pollSeconds: 30, openingQueue: 'now', transport: 'local',
}
export const useReceiverStore = create<{
  byDevice: Record<string, ReceiverPreferences>
  set: (key: string, patch: Partial<ReceiverPreferences>) => void
}>()(persist((set) => ({ byDevice: {}, set: (key, patch) => set(s => ({ byDevice: { ...s.byDevice, [key]: { ...receiverDefaults, ...s.byDevice[key], ...patch } } })) }), { name: 'ordevo-receiver-v2' }))
