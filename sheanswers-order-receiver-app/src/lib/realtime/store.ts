import { create } from 'zustand';

interface RealtimeState {
  socketConnected: boolean;
  setSocketConnected: (connected: boolean) => void;
}

export const useRealtimeStore = create<RealtimeState>((set) => ({
  socketConnected: false,
  setSocketConnected: (socketConnected) => set({ socketConnected }),
}));
