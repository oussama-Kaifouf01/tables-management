import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { resolve, join, basename } from 'node:path'
import bundledFfmpegPath from 'ffmpeg-static'
import net from 'node:net'
import os from 'node:os'

const host = process.env.ORDEVO_RECORDER_HOST || '127.0.0.1'
const port = Number(process.env.ORDEVO_RECORDER_PORT || 17871)
const apiKey = process.env.ORDEVO_RECORDER_API_KEY || ''
const ffmpeg = process.env.FFMPEG_PATH || bundledFfmpegPath || 'ffmpeg'
const recordingsDir = resolve(process.env.ORDEVO_RECORDINGS_DIR || './recordings')
mkdirSync(recordingsDir, { recursive: true })

const active = new Map()
const stopTimers = new Map()

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-ordevo-recorder-key', 'access-control-allow-methods': 'GET,POST,OPTIONS' })
  res.end(JSON.stringify(body))
}

function safeId(value) {
  const result = String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120)
  if (!result) throw new Error('orderId is required')
  return result
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
}

function authorized(req, url) {
  return !apiKey || req.headers['x-ordevo-recorder-key'] === apiKey || url.searchParams.get('key') === apiKey
}

function stopActive(orderId) {
  const recording = active.get(orderId)
  if (!recording) return
  recording.process.kill('SIGINT')
  active.delete(orderId)
  const timer = stopTimers.get(orderId)
  if (timer) clearTimeout(timer)
  stopTimers.delete(orderId)
}

function privatePrinterHost(value) {
  const address = String(value || '').trim()
  if (net.isIP(address) !== 4) throw new Error('Printer host must be a private IPv4 address')
  const octets = address.split('.').map(Number)
  const allowed = octets[0] === 10 || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) || (octets[0] === 192 && octets[1] === 168)
  if (!allowed) throw new Error('Printer must be on the local private network')
  return address
}

function connectPrinter(hostname, printerPort, payload) {
  return new Promise((resolvePromise, reject) => {
    const socket = net.createConnection({ host: hostname, port: printerPort })
    const timeout = setTimeout(() => socket.destroy(new Error('Printer connection timed out')), 1500)
    socket.once('error', reject)
    socket.once('connect', () => {
      clearTimeout(timeout)
      if (payload) socket.end(payload, () => resolvePromise(true))
      else { socket.end(); resolvePromise(true) }
    })
  })
}

async function discoverPrinters() {
  const prefixes = new Set()
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal && entry.netmask === '255.255.255.0') prefixes.add(entry.address.split('.').slice(0, 3).join('.'))
    }
  }
  const candidates = [...prefixes].flatMap((prefix) => Array.from({ length: 254 }, (_, index) => `${prefix}.${index + 1}`))
  const found = await Promise.all(candidates.map(async (address) => {
    try { await connectPrinter(address, 9100); return { host: address, port: 9100, protocol: 'escpos-tcp' } } catch { return null }
  }))
  return found.filter(Boolean)
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {})
  const url = new URL(req.url, `http://${req.headers.host || `${host}:${port}`}`)
  if (!authorized(req, url)) return json(res, 401, { error: 'Invalid recorder API key' })
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      const installed = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' }).status === 0
      return json(res, 200, { ok: true, ffmpeg: installed, activeOrderIds: [...active.keys()] })
    }
    if (req.method === 'GET' && url.pathname === '/printers/discover') {
      return json(res, 200, { printers: await discoverPrinters() })
    }
    if (req.method === 'POST' && url.pathname === '/printers/check') {
      const body = await readBody(req)
      const printerHost = privatePrinterHost(body.host)
      const printerPort = Math.min(65535, Math.max(1, Number(body.port || 9100)))
      await connectPrinter(printerHost, printerPort)
      return json(res, 200, { ok: true, host: printerHost, port: printerPort })
    }
    if (req.method === 'POST' && url.pathname === '/printers/print') {
      const body = await readBody(req)
      const printerHost = privatePrinterHost(body.host)
      const printerPort = Math.min(65535, Math.max(1, Number(body.port || 9100)))
      const payload = Buffer.from(String(body.data || ''), 'base64')
      if (!payload.length || payload.length > 1024 * 1024) return json(res, 400, { error: 'Print job must contain 1 byte to 1 MB' })
      await connectPrinter(printerHost, printerPort, payload)
      const cutCommands = payload.reduce((count, byte, index) => count + (byte === 0x1d && payload[index + 1] === 0x56 ? 1 : 0), 0)
      console.log(`[printer] ${body.jobType || 'receipt'} ${payload.length} bytes, ${cutCommands} cut command(s) -> ${printerHost}:${printerPort}`)
      return json(res, 200, { ok: true, label: `${printerHost}:${printerPort}`, bytes: payload.length, cutCommands })
    }
    if (req.method === 'POST' && url.pathname === '/recordings/start') {
      const body = await readBody(req)
      const orderId = safeId(body.orderId)
      if (!String(body.rtspUrl || '').startsWith('rtsp://')) return json(res, 400, { error: 'A valid rtsp:// URL is required' })
      const pendingStop = stopTimers.get(orderId)
      if (pendingStop) { clearTimeout(pendingStop); stopTimers.delete(orderId) }
      if (active.has(orderId)) return json(res, 200, { ok: true, alreadyRecording: true })
      const filename = `${orderId}__${Date.now()}.mp4`
      const output = join(recordingsDir, filename)
      const child = spawn(ffmpeg, ['-rtsp_transport', 'tcp', '-i', body.rtspUrl, '-map', '0:v:0', '-map', '0:a?', '-c', 'copy', '-movflags', '+faststart', '-y', output], { stdio: ['ignore', 'ignore', 'pipe'] })
      child.stderr.on('data', () => undefined)
      child.on('error', () => { if (active.get(orderId)?.process === child) active.delete(orderId) })
      child.once('exit', () => { if (active.get(orderId)?.process === child) active.delete(orderId) })
      const recording = { orderId, output, filename, process: child, startedAt: body.startedAt || new Date().toISOString() }
      active.set(orderId, recording)
      return json(res, 200, { ok: true, orderId, startedAt: recording.startedAt })
    }
    if (req.method === 'POST' && url.pathname === '/recordings/stop') {
      const body = await readBody(req)
      const orderId = safeId(body.orderId)
      if (!active.has(orderId)) return json(res, 200, { ok: true, recording: false })
      const delay = Math.min(300, Math.max(0, Number(body.tailSeconds ?? 30))) * 1000
      const previousTimer = stopTimers.get(orderId)
      if (previousTimer) clearTimeout(previousTimer)
      stopTimers.set(orderId, setTimeout(() => stopActive(orderId), delay))
      return json(res, 200, { ok: true, stopsInSeconds: delay / 1000 })
    }
    if (req.method === 'GET' && url.pathname === '/recordings/replay') {
      const orderId = safeId(url.searchParams.get('orderId'))
      const file = readdirSync(recordingsDir).filter((name) => name.startsWith(`${orderId}__`) && name.endsWith('.mp4')).sort().at(-1)
      if (!file) return json(res, 404, { error: 'No local recording found for this order' })
      const publicHost = req.headers.host || `${host}:${port}`
      return json(res, 200, { url: `http://${publicHost}/recordings/file/${encodeURIComponent(file)}${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}` })
    }
    if (req.method === 'GET' && url.pathname.startsWith('/recordings/file/')) {
      const file = basename(decodeURIComponent(url.pathname.slice('/recordings/file/'.length)))
      const path = join(recordingsDir, file)
      if (!existsSync(path)) return json(res, 404, { error: 'Recording not found' })
      const size = statSync(path).size
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': size, 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' })
      return createReadStream(path).pipe(res)
    }
    return json(res, 404, { error: 'Not found' })
  } catch (error) {
    return json(res, 500, { error: error?.message || 'Recorder error' })
  }
})

server.listen(port, host, () => console.log(`Ordevo recorder listening on http://${host}:${port}`))
