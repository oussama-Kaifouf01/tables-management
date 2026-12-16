import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type POSPrinterMethod = 'system' | 'network' | 'webusb' | 'webserial' | 'builtin'
export type POSReceiptWidth = '58mm' | '80mm'
export type POSNetworkPrintMode = 'visual' | 'text'

interface POSPrinterStore {
  method: POSPrinterMethod
  receiptWidth: POSReceiptWidth
  autoPrintOnPayment: boolean
  networkHost: string
  networkPort: number
  networkPrintMode: POSNetworkPrintMode
  lastDetectedAt: string | null
  lastPrinterLabel: string | null
  setMethod: (method: POSPrinterMethod) => void
  setReceiptWidth: (width: POSReceiptWidth) => void
  setAutoPrintOnPayment: (enabled: boolean) => void
  setNetworkPrinter: (host: string, port: number) => void
  setNetworkPrintMode: (mode: POSNetworkPrintMode) => void
  setLastPrinter: (label: string | null) => void
}

export const usePOSPrinterStore = create<POSPrinterStore>()(
  persist(
    (set) => ({
      method: 'system',
      receiptWidth: '80mm',
      autoPrintOnPayment: false,
      networkHost: '192.168.100.136',
      networkPort: 9100,
      networkPrintMode: 'visual',
      lastDetectedAt: null,
      lastPrinterLabel: null,

      setMethod: (method) => set({ method }),
      setReceiptWidth: (receiptWidth) => set({ receiptWidth }),
      setAutoPrintOnPayment: (autoPrintOnPayment) => set({ autoPrintOnPayment }),
      setNetworkPrinter: (networkHost, networkPort) => set({ networkHost, networkPort }),
      setNetworkPrintMode: (networkPrintMode) => set({ networkPrintMode }),
      setLastPrinter: (lastPrinterLabel) => set({
        lastPrinterLabel,
        lastDetectedAt: lastPrinterLabel ? new Date().toISOString() : null,
      }),
    }),
    {
      name: 'pos-printer-store',
      partialize: (state) => ({
        method: state.method,
        receiptWidth: state.receiptWidth,
        autoPrintOnPayment: state.autoPrintOnPayment,
        networkHost: state.networkHost,
        networkPort: state.networkPort,
        networkPrintMode: state.networkPrintMode,
        lastDetectedAt: state.lastDetectedAt,
        lastPrinterLabel: state.lastPrinterLabel,
      }),
    },
  ),
)
