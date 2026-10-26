import { toPng } from 'html-to-image';

const $ = (selector) => document.querySelector(selector);
const emulator = $('#emulator');
const statusPill = $('#device-status');
const statusMessage = $('#status-message');
const currentReceipt = $('#current-receipt');
const historyList = $('#history-list');
const receiptHeader = $('#receipt-header');
const appState = { receipts: [], current: null, selected: null, connected: false };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function imageRoute(kind, text, extra = '') {
  return `/api/${kind}?text=${encodeURIComponent(text)}${extra}`;
}

function renderEvent(event) {
  const align = ['left', 'center', 'right'].includes(event.align) ? event.align : 'left';
  const fontSize = Math.max(10, Math.min(27, Number(event.fontSize || 30) * 0.55));
  const style = `text-align:${align};font-size:${fontSize}px;font-weight:${event.bold ? 700 : 400};text-decoration:${event.underline ? 'underline' : 'none'};transform:scaleX(${event.doubleWidth ? 1.2 : 1});transform-origin:${align === 'right' ? 'right' : align === 'center' ? 'center' : 'left'}`;
  if (event.type === 'text') return `<div class="receipt-text" style="${style}">${esc(event.text).replace(/\n/g, '<br>')}</div>`;
  if (event.type === 'image') return `<div class="receipt-image" style="text-align:${align}"><img alt="Printed image" src="data:image/png;base64,${event.image}"></div>`;
  if (event.type === 'qr') return `<div class="receipt-code" style="text-align:${align}"><img alt="QR code" src="${imageRoute('qr', event.text)}"></div>`;
  if (event.type === 'barcode') {
    const symbologies = ['upca', 'upce', 'ean13', 'ean8', 'code39', 'interleaved2of5', 'rationalizedCodabar', 'code93', 'code128'];
    const sym = symbologies[Number(event.symbology)] || 'code128';
    return `<div class="receipt-code" style="text-align:${align}"><img alt="Barcode" src="${imageRoute('barcode', event.text, `&sym=${encodeURIComponent(sym)}`)}"></div>`;
  }
  if (event.type === 'columns') {
    const cols = Array.isArray(event.columns) ? event.columns : [];
    const total = cols.reduce((sum, col) => sum + Math.max(1, Number(col.width) || 1), 0);
    return `<div class="receipt-columns">${cols.map((col) => `<span style="width:${100 * Math.max(1, Number(col.width) || 1) / total}%;text-align:${['left', 'center', 'right'].includes(col.align) ? col.align : 'left'}">${esc(col.text)}</span>`).join('')}</div>`;
  }
  if (event.type === 'cut') return '<div class="cut-mark"><span>cut</span></div>';
  if (event.type === 'drawer') return '<div class="cut-mark"><span>cash drawer</span></div>';
  if (event.type === 'raw') return '<div class="raw-mark">Raw printer data captured</div>';
  return '';
}

function receiptBody(receipt) {
  const events = receipt?.events || [];
  return events.map(renderEvent).join('') || '<div class="empty-paper">Printed receipts will appear here.</div>';
}

function selectedReceipt() {
  if (appState.selected === 'current' && appState.current) return appState.current;
  if (appState.selected) return appState.receipts.find((receipt) => receipt.id === appState.selected) || appState.current || appState.receipts[0];
  return appState.current || appState.receipts[0] || null;
}

function updateReceiptView() {
  const receipt = selectedReceipt();
  const isPending = receipt && receipt.id === appState.current?.id;
  currentReceipt.innerHTML = receiptBody(receipt);
  receiptHeader.textContent = receipt ? `${isPending ? 'Printing now' : 'Receipt'} · ${new Date(receipt.createdAt).toLocaleString()}` : 'Waiting for a print job';
  $('#download-png').disabled = !receipt;
  $('#download-pdf').disabled = !receipt;
}

function renderHistory() {
  const rows = [];
  if (appState.current) rows.push({ ...appState.current, pending: true });
  for (const item of appState.receipts) {
    if (item.id !== appState.current?.id) rows.push(item);
  }
  historyList.innerHTML = rows.length ? rows.slice(0, 12).map((receipt) => {
    const heading = (receipt.events.find((event) => event.type === 'text')?.text || 'Receipt').replace(/\s+/g, ' ').trim().slice(0, 42);
    const selected = receipt.id === appState.selected || (!appState.selected && receipt.id === appState.current?.id);
    return `<button class="history-item ${selected ? 'selected' : ''}" data-id="${esc(receipt.id)}"><strong>${esc(heading || 'Receipt')}</strong><small>${receipt.pending ? 'Printing…' : new Date(receipt.createdAt).toLocaleString()}</small></button>`;
  }).join('') : '<p class="history-empty">No print jobs yet.</p>';
  historyList.querySelectorAll('[data-id]').forEach((button) => button.addEventListener('click', () => {
    appState.selected = button.dataset.id;
    updateReceiptView();
    renderHistory();
  }));
}

function updateDevice(status) {
  appState.connected = status.connected;
  statusPill.classList.toggle('online', status.connected);
  statusPill.classList.toggle('offline', !status.connected);
  statusPill.textContent = status.connected ? 'Android ready' : 'Starting Android';
  statusMessage.textContent = status.message || (status.connected ? 'V2s profile · Android 11 · 720 × 1440' : 'The emulator is booting and installing the existing POS app.');
  emulator.classList.toggle('offline', !status.connected);
}

function applyState(state) {
  appState.receipts = state.receipts || [];
  appState.current = state.current || null;
  updateDevice(state.device || { connected: false });
  if (appState.selected && appState.selected !== 'current' && !appState.receipts.some((receipt) => receipt.id === appState.selected)) appState.selected = null;
  updateReceiptView();
  renderHistory();
}

async function refresh() {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' });
    if (response.ok) applyState(await response.json());
  } catch { }
}

async function deviceAction(action) {
  const button = document.querySelector(`[data-action="${action}"]`);
  if (button) button.disabled = true;
  try { await fetch(`/api/device/${action}`, { method: 'POST' }); }
  finally { if (button) button.disabled = false; }
}

$('#home').addEventListener('click', () => deviceAction('home'));
$('#back').addEventListener('click', () => deviceAction('back'));
$('#restart-app').addEventListener('click', () => deviceAction('restart'));
$('#refresh').addEventListener('click', refresh);
$('#download-pdf').addEventListener('click', () => window.print());
$('#download-png').addEventListener('click', async () => {
  const paper = $('#current-receipt');
  const dataUrl = await toPng(paper, { pixelRatio: 2, cacheBust: true, backgroundColor: '#ffffff' });
  const link = document.createElement('a');
  link.download = `sunmi-receipt-${Date.now()}.png`;
  link.href = dataUrl;
  link.click();
});

const stream = new EventSource('/api/stream');
stream.addEventListener('state', (event) => {
  try { applyState(JSON.parse(event.data)); } catch { }
});
stream.onerror = () => { statusMessage.textContent = 'Reconnecting to the simulator…'; };
refresh();
setInterval(refresh, 5000);
