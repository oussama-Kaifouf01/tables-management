import { app, BrowserWindow, ipcMain, session } from 'electron'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const POS_URL = process.env.ORDEVO_POS_URL || 'https://app.sheanswers.com/terminal.html'
const DEFAULT_PORT = 9100

function privateIPv4(value: unknown) {
  const host = String(value ?? '').trim()
  if (net.isIP(host) !== 4) throw new Error('Printer host must be an IPv4 address')
  const parts = host.split('.').map(Number)
  const allowed = parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168)
  if (!allowed) throw new Error('Printer must be on the local private network')
  return host
}

function portNumber(value: unknown) {
  const port = Number(value || DEFAULT_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid printer port')
  return port
}

function tcp(host: string, port: number, payload?: Buffer) {
  return new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host, port })
    const timer = setTimeout(() => socket.destroy(new Error('Printer connection timed out')), 1800)
    const fail = (error: Error) => { clearTimeout(timer); reject(error) }
    socket.once('error', fail)
    socket.once('connect', () => {
      clearTimeout(timer)
      if (payload) socket.end(payload, resolve)
      else socket.end(resolve)
    })
  })
}

async function discoverPrinters() {
  const prefixes = new Set<string>()
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal && entry.netmask === '255.255.255.0') prefixes.add(entry.address.split('.').slice(0, 3).join('.'))
    }
  }
  const candidates = [...prefixes].flatMap(prefix => Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`))
  const found = await Promise.all(candidates.map(async host => {
    try { await tcp(host, DEFAULT_PORT); return { host, port: DEFAULT_PORT, protocol: 'escpos-tcp', macAddress: null } }
    catch { return null }
  }))
  return found.filter((printer): printer is NonNullable<typeof printer> => printer !== null)
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#11100f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  void window.loadURL(POS_URL)
  return window
}

ipcMain.handle('printer:print', async (_event, request: { host: unknown; port: unknown; data: unknown }) => {
  const host = privateIPv4(request.host)
  const port = portNumber(request.port)
  const data = Buffer.from(String(request.data ?? ''), 'base64')
  if (!data.length || data.length > 1024 * 1024) throw new Error('Print job must contain 1 byte to 1 MB')
  await tcp(host, port, data)
  return { ok: true, label: `${host}:${port}` }
})

ipcMain.handle('printer:discover', () => discoverPrinters())

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => callback(permission === 'notifications'))
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
