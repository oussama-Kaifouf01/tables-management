import { Buffer } from 'buffer'
import * as Network from 'expo-network'
import TcpSocket from 'react-native-tcp-socket'

export type NetworkPrinter = { host: string; port: number; protocol: 'escpos-tcp'; macAddress: null }

const DEFAULT_PORT = 9100

function writeTcp(host: string, port: number, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      error ? reject(error) : resolve()
    }
    const socket = TcpSocket.createConnection({ host, port, connectTimeout: 3500 }, () => {
      socket.write(Buffer.from(bytes).toString('base64'), 'base64', () => {
        socket.end()
        finish()
      })
    })
    socket.on('error', (error) => finish(error instanceof Error ? error : new Error(String(error))))
    socket.on('timeout', () => { socket.destroy(); finish(new Error('Printer connection timed out')) })
    socket.on('close', () => finish())
  })
}

export async function printRaster(host: string, port: number, base64: string, cut = true): Promise<void> {
  const body = Uint8Array.from(Buffer.from(base64, 'base64'))
  const tail = cut ? new Uint8Array([0x0a, 0x0a, 0x1d, 0x56, 0x00]) : new Uint8Array([0x0a, 0x0a])
  const bytes = new Uint8Array(2 + body.length + tail.length)
  bytes.set([0x1b, 0x40])
  bytes.set(body, 2)
  bytes.set(tail, 2 + body.length)
  await writeTcp(host, port || DEFAULT_PORT, bytes)
}

export async function discoverPrinters(): Promise<NetworkPrinter[]> {
  const address = await Network.getIpAddressAsync()
  if (!address || address === '0.0.0.0') return []
  const parts = address.split('.')
  if (parts.length !== 4) return []
  const prefix = parts.slice(0, 3).join('.')
  const candidates = Array.from({ length: 254 }, (_, index) => `${prefix}.${index + 1}`)
  const found: NetworkPrinter[] = []
  // Keep the scan bounded so a busy restaurant network is not flooded.
  for (let offset = 0; offset < candidates.length; offset += 24) {
    const batch = candidates.slice(offset, offset + 24)
    const results = await Promise.all(batch.map(async (host) => {
      try {
        await writeTcp(host, DEFAULT_PORT, new Uint8Array([0x1b, 0x40]))
        return { host, port: DEFAULT_PORT, protocol: 'escpos-tcp' as const, macAddress: null }
      } catch {
        return null
      }
    }))
    found.push(...results.filter((printer): printer is NetworkPrinter => printer !== null))
  }
  return found
}
