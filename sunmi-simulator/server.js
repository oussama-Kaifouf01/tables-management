'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const http = require('node:http');
const { promisify } = require('node:util');
const bwipjs = require('bwip-js');
const httpProxy = require('http-proxy');
const QRCode = require('qrcode');

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 3000);
const SERIAL = process.env.ANDROID_SERIAL || 'android:5555';
const RECEIVER_PACKAGE = 'com.sheanswers.receiver';
const PRINTER_PACKAGE = 'woyou.aidlservice.jiuiv5';
const DATA_DIR = '/data';
const STATE_FILE = path.join(DATA_DIR, 'receipts.json');
const RECEIVER_APK = path.join(DATA_DIR, 'receiver.apk');
const HELPER_APK = path.join(__dirname, 'sunmi-virtual-printer.apk');
const RECEIVER_SHA = (process.env.RECEIVER_APK_SHA256 || '').toLowerCase();
const AUTH_USER = process.env.AUTH_USERNAME || 'akram';
const AUTH_PASS = process.env.AUTH_PASSWORD || '';
const INACTIVITY_MS = 3000;

fs.mkdirSync(DATA_DIR, { recursive: true });

let state = {
  device: { connected: false, installed: false, message: 'Waiting for Android to boot.' },
  receipts: [],
  current: null,
  lastSeq: 0,
};
let lastPersist = '';
let lastDeviceCheck = 0;
let bootPromise = null;
let lastEventHash = '';
const streams = new Set();

try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  state = { ...state, ...saved, device: { ...state.device, ...(saved.device || {}) } };
} catch { }

function publicState() {
  return { device: state.device, current: state.current, receipts: state.receipts };
}

function broadcast() {
  const data = `event: state\ndata: ${JSON.stringify(publicState())}\n\n`;
  for (const response of streams) {
    try { response.write(data); } catch { streams.delete(response); }
  }
}

function persist() {
  const json = JSON.stringify(state);
  if (json === lastPersist) return;
  lastPersist = json;
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, STATE_FILE);
}

function setDevice(device) {
  const next = { ...state.device, ...device };
  if (JSON.stringify(next) !== JSON.stringify(state.device)) {
    state.device = next;
    persist();
    broadcast();
  }
}

function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isAuthorized(req) {
  if (!AUTH_PASS) return false;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;
  try {
    const supplied = Buffer.from(header.slice(6), 'base64').toString('utf8');
    return safeEqual(supplied, `${AUTH_USER}:${AUTH_PASS}`);
  } catch { return false; }
}

function unauthorized(res) {
  res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="SUNMI Simulator", charset="UTF-8"', 'Cache-Control': 'no-store' });
  res.end('Authentication required');
}

function run(command, args, options = {}) {
  return execFileAsync(command, args, { timeout: options.timeout || 20000, maxBuffer: options.maxBuffer || 16 * 1024 * 1024, encoding: options.encoding || 'utf8' });
}

async function adb(args, options = {}) {
  return run('adb', ['-s', SERIAL, ...args], options);
}

async function ensureReceiverApk() {
  if (!process.env.RECEIVER_APK_URL) throw new Error('APK URL is not configured');
  let valid = false;
  try {
    const digest = crypto.createHash('sha256').update(fs.readFileSync(RECEIVER_APK)).digest('hex');
    valid = digest === RECEIVER_SHA;
  } catch { }
  if (valid) return;

  const response = await fetch(process.env.RECEIVER_APK_URL, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`APK download returned HTTP ${response.status}`);
  const tmp = `${RECEIVER_APK}.tmp`;
  const output = fs.createWriteStream(tmp);
  const hash = crypto.createHash('sha256');
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 350 * 1024 * 1024) throw new Error('APK exceeds the 350 MB safety limit');
    hash.update(chunk);
    if (!output.write(chunk)) await new Promise((resolve) => output.once('drain', resolve));
  }
  await new Promise((resolve, reject) => output.end((error) => error ? reject(error) : resolve()));
  const digest = hash.digest('hex');
  if (digest !== RECEIVER_SHA) {
    fs.rmSync(tmp, { force: true });
    throw new Error('Downloaded APK checksum did not match the saved build');
  }
  fs.renameSync(tmp, RECEIVER_APK);
}

async function provisionDevice() {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    let stage = 'adb-connect';
    try {
      setDevice({ connected: false, installed: false, message: 'Connecting to Android…' });
      await run('adb', ['connect', SERIAL], { timeout: 12000 });
      stage = 'adb-wait-for-device';
      await adb(['wait-for-device'], { timeout: 900000 });

      stage = 'android-boot';
      let booted = false;
      for (let attempt = 0; attempt < 900; attempt++) {
        try {
          const { stdout } = await adb(['shell', 'getprop', 'sys.boot_completed'], { timeout: 8000 });
          if (stdout.trim() === '1') { booted = true; break; }
        } catch { }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (!booted) throw new Error('Android did not finish booting');

      stage = 'download-pos-apk';
      await ensureReceiverApk();
      stage = 'configure-screen';
      await adb(['shell', 'wm', 'size', '720x1440']);
      await adb(['shell', 'wm', 'density', '320']);
      await adb(['shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0']);
      stage = 'install-printer-service';
      await adb(['install', '-r', HELPER_APK], { timeout: 180000 });
      stage = 'install-pos-app';
      await adb(['install', '-r', RECEIVER_APK], { timeout: 240000 });
      stage = 'launch-pos-app';
      await adb(['shell', 'monkey', '-p', RECEIVER_PACKAGE, '1'], { timeout: 30000 });
      setDevice({ connected: true, installed: true, message: 'POS app installed · Android 11 · 720 × 1440' });
    } catch (error) {
      const message = error.message.includes('checksum') ? 'The downloaded POS APK failed its checksum check.'
        : error.message.includes('HTTP') ? 'The existing POS APK could not be downloaded.'
          : error.message.includes('URL') ? 'The existing POS APK download is not configured.'
            : error.message.includes('booting') ? 'Android has not finished booting yet.'
              : 'Waiting for the emulator and existing POS app to become ready.';
      setDevice({ connected: false, installed: false, message });
      console.error(`[simulator] provisioning attempt failed stage=${stage} name=${error.name || 'Error'} code=${error.code ?? 'none'} killed=${Boolean(error.killed)}`);
    } finally {
      bootPromise = null;
    }
  })();
  return bootPromise;
}

function finalizeCurrent() {
  if (!state.current?.events?.length) return;
  const completed = { ...state.current, pending: false };
  state.receipts = [completed, ...state.receipts.filter((item) => item.id !== completed.id)].slice(0, 100);
  state.current = null;
  persist();
  broadcast();
}

function consumeEvents(output) {
  const raw = Buffer.isBuffer(output) ? output.toString('utf8') : String(output || '');
  const records = raw.split(/\r?\n/).filter(Boolean);
  let changed = false;
  for (const line of records) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (!Number.isSafeInteger(event.seq) || event.seq <= state.lastSeq) continue;
    state.lastSeq = event.seq;
    const time = Number(event.at) || Date.now();
    const forceCut = event.type === 'cut';
    if (state.current && time - Number(state.current.updatedAt) > INACTIVITY_MS) finalizeCurrent();
    if (!state.current) state.current = { id: `receipt-${event.seq}`, createdAt: time, updatedAt: time, pending: true, events: [] };
    state.current.events.push(event);
    state.current.updatedAt = time;
    changed = true;
    if (forceCut) finalizeCurrent();
  }
  if (state.current && Date.now() - Number(state.current.updatedAt) > INACTIVITY_MS) finalizeCurrent();
  if (changed) {
    persist();
    broadcast();
  }
}

async function pollPrinterEvents() {
  if (!state.device.connected) return;
  try {
    const { stdout } = await adb(['exec-out', 'run-as', PRINTER_PACKAGE, 'cat', 'files/print-events.jsonl'], { timeout: 12000, maxBuffer: 64 * 1024 * 1024 });
    const hash = crypto.createHash('sha1').update(stdout).digest('hex');
    if (hash !== lastEventHash) {
      lastEventHash = hash;
      consumeEvents(stdout);
    } else if (state.current && Date.now() - Number(state.current.updatedAt) > INACTIVITY_MS) {
      finalizeCurrent();
    }
  } catch { }
}

function startWorkers() {
  const heartbeat = async () => {
    const now = Date.now();
    if (!state.device.connected && now - lastDeviceCheck > 5000) {
      lastDeviceCheck = now;
      await provisionDevice();
    } else if (state.device.connected) {
      try {
        const { stdout } = await adb(['shell', 'getprop', 'sys.boot_completed'], { timeout: 8000 });
        if (stdout.trim() !== '1') setDevice({ connected: false, installed: false, message: 'Android is restarting…' });
      } catch {
        setDevice({ connected: false, installed: false, message: 'Reconnecting to Android…' });
      }
    }
    await pollPrinterEvents();
  };
  heartbeat();
  setInterval(heartbeat, 3000);
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}

async function routeApi(req, res, url) {
  if (url.pathname === '/api/device/logs' && req.method === 'GET') {
    const logDirectory = '/android-home/logs';
    const names = ['device.stdout.log', 'device.stderr.log'];
    const logs = names.map((name) => {
      const file = path.join(logDirectory, name);
      if (!fs.existsSync(file)) return { name, lines: [] };
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).slice(-80);
      return { name, lines };
    });
    return sendJson(res, 200, { logs });
  }
  if (url.pathname === '/api/state' && req.method === 'GET') return sendJson(res, 200, publicState());
  if (url.pathname === '/api/stream' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`event: state\ndata: ${JSON.stringify(publicState())}\n\n`);
    streams.add(res);
    req.on('close', () => streams.delete(res));
    return;
  }
  if (url.pathname === '/api/qr' && req.method === 'GET') {
    try {
      const svg = await QRCode.toString(url.searchParams.get('text') || '', { type: 'svg', width: 240, margin: 1, errorCorrectionLevel: 'M' });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' });
      return res.end(svg);
    } catch { return sendJson(res, 400, { error: 'Invalid QR data' }); }
  }
  if (url.pathname === '/api/barcode' && req.method === 'GET') {
    try {
      const svg = bwipjs.toSVG({ bcid: url.searchParams.get('sym') || 'code128', text: url.searchParams.get('text') || '', scale: 2, height: 12, includetext: true, textxalign: 'center', padding: 2 });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' });
      return res.end(svg);
    } catch { return sendJson(res, 400, { error: 'Invalid barcode data' }); }
  }
  if (url.pathname === '/api/screenshot' && req.method === 'GET') {
    try {
      const { stdout } = await adb(['exec-out', 'screencap', '-p'], { timeout: 15000, maxBuffer: 20 * 1024 * 1024, encoding: 'buffer' });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      return res.end(stdout);
    } catch { return sendJson(res, 503, { error: 'Android is still starting' }); }
  }
  const action = url.pathname.match(/^\/api\/device\/(home|back|restart)$/)?.[1];
  if (action && req.method === 'POST') {
    if (!state.device.connected) return sendJson(res, 503, { error: 'Android is still starting' });
    try {
      if (action === 'home') await adb(['shell', 'input', 'keyevent', '3']);
      if (action === 'back') await adb(['shell', 'input', 'keyevent', '4']);
      if (action === 'restart') await adb(['shell', 'monkey', '-p', RECEIVER_PACKAGE, '1']);
      return sendJson(res, 200, { ok: true });
    } catch { return sendJson(res, 503, { error: 'Could not send the Android action' }); }
  }
  return sendJson(res, 404, { error: 'Not found' });
}

const proxy = httpProxy.createProxyServer({ target: 'http://android:6080', ws: true, changeOrigin: true, xfwd: true });
proxy.on('error', (_error, req, res) => {
  if (res && typeof res.writeHead === 'function' && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Android web display is starting');
  } else if (res && typeof res.destroy === 'function') res.destroy();
});
const logProxy = httpProxy.createProxyServer({ target: 'http://android:9000', ws: true, changeOrigin: true, xfwd: true });
logProxy.on('error', (_error, req, res) => {
  if (res && typeof res.writeHead === 'function' && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Android logs are starting');
  } else if (res && typeof res.destroy === 'function') res.destroy();
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true, connected: state.device.connected });
  if (!isAuthorized(req)) return unauthorized(res);

  if (url.pathname.startsWith('/emulator/')) {
    req.url = req.url.replace(/^\/emulator/, '') || '/';
    return proxy.web(req, res);
  }
  if (url.pathname.startsWith('/android-logs/')) {
    req.url = req.url.replace(/^\/android-logs/, '') || '/';
    return logProxy.web(req, res);
  }
  if (url.pathname.startsWith('/api/')) return routeApi(req, res, url);

  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return fs.createReadStream(path.join(__dirname, 'public/index.html')).pipe(res);
  }
  if (url.pathname === '/style.css' || url.pathname === '/app.js') {
    const file = path.join(__dirname, 'public', path.basename(url.pathname));
    res.writeHead(200, { 'Content-Type': url.pathname.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    return fs.createReadStream(file).pipe(res);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.on('upgrade', (req, socket, head) => {
  if (!isAuthorized(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm="SUNMI Simulator"\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  if (!req.url.startsWith('/emulator/')) return socket.destroy();
  req.url = req.url.replace(/^\/emulator/, '') || '/';
  proxy.ws(req, socket, head);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[simulator] portal listening on ${PORT}`);
  startWorkers();
});
