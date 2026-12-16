import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('__ORDEVO_NATIVE__', {
  platform: 'electron',
  deviceId: `electron-${process.platform}-${process.arch}`,
  version: 1,
  printEscPos: (host: string, port: number, data: string, cut = true) =>
    ipcRenderer.invoke('printer:print', { host, port, data, cut }),
  discoverPrinters: () => ipcRenderer.invoke('printer:discover'),
})
