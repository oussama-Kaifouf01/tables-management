import i18n from '../i18n'
import { translateUi } from '@/lib/uiTranslation'
import type { POSOrder, TenderType } from '@/lib/types/pos'
import type { POSPrinterMethod, POSReceiptWidth } from '@/lib/store/usePOSPrinterStore'
import { STRAPI_BASE_URL } from '@/config/api'
import { DEFAULT_POS_CURRENCY, formatPOSMoney } from './currency'
import { getLocalRecorderConfig } from './localVideoRecorder'
import { usePOSPrinterStore } from '@/lib/store/usePOSPrinterStore'
import html2canvas from 'html2canvas'
import { getNativePrinterBridge } from '@/lib/nativeShell'

export interface PrinterCapabilities {
  systemPrint: boolean
  webUsb: boolean
  webSerial: boolean
  webBluetooth: boolean
}

export interface ReceiptRestaurant {
  name?: string
  email?: string
  phone?: string
  currency?: string
  address?: {
    address1?: string
    address2?: string
    city?: string
    country?: string
  }
  ticketLogo?: {
    url?: string
  } | null
}

export interface ReceiptPaymentSummary {
  amountPaid: number
  tipAmount: number
  taxTotal: number
  change: number
  tenderType: TenderType | string
}

export interface ReceiptPrintInput {
  /** Receiver-only fulfillment/contact header; ordinary POS receipts are unchanged. */
  receiverDetails?: string[]
  order: POSOrder
  restaurant?: ReceiptRestaurant | null
  payment?: ReceiptPaymentSummary | null
  width: POSReceiptWidth
  kind?: 'customer' | 'kitchen'
}

export interface PrintReceiptOptions extends ReceiptPrintInput {
  method: POSPrinterMethod
  /** Automatic queue processing must never open the browser USB chooser. */
  allowUsbPrompt?: boolean
}

const encoder = new TextEncoder()

function money(n: number, currency = DEFAULT_POS_CURRENCY) {
  return formatPOSMoney(n, currency)
}

function itemQuantityLabel(item: { quantity: number; weightGrams?: number | null }) {
  if (item.weightGrams != null) {
    const grams = Number(item.weightGrams)
    return grams % 1000 === 0 ? `${grams / 1000} kg` : `${grams} g`
  }
  return `${item.quantity} x`
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function receiptOrderNumber(order: POSOrder) {
  return order.orderLabel ?? order.orderNumber ?? '—'
}

function logoUrl(restaurant?: ReceiptRestaurant | null) {
  const url = restaurant?.ticketLogo?.url
  if (!url) return null
  return url.startsWith('http') ? url : `${STRAPI_BASE_URL}${url}`
}

function receiptTotals(order: POSOrder, payment?: ReceiptPaymentSummary | null) {
  const items = (order.orderItems ?? []).filter((i) => i.status !== 'voided')
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const paidTotal = payment?.amountPaid ?? (order.payments ?? [])
    .filter((p) => p.status === 'completed')
    .reduce((sum, p) => sum + p.amount + (p.tipAmount ?? 0), 0)
  return { items, subtotal, paidTotal, total: subtotal }
}

function receiptItemOptions(item: POSOrder['orderItems'][number], includeNotes = false) {
  if (!Array.isArray(item.modifiers)) return []
  return item.modifiers.flatMap((raw: any) => {
    if (!raw?.name) return []
    const quantity = Math.max(1, Number(raw.quantity) || 1)
    const price = Number(raw.priceDelta ?? 0) * quantity * Math.max(1, Number(item.quantity) || 1)
    return [{
      label: `${quantity > 1 ? `${quantity}x ` : ''}${raw.group ? `${raw.group}: ` : ''}${raw.name}${includeNotes && raw.notes ? ` - ${raw.notes}` : ''}`,
      price: Number.isFinite(price) ? price : 0,
    }]
  })
}

function groupReceiptItems(items: POSOrder['orderItems']) {
  const groups = new Map<string, POSOrder['orderItems']>()
  for (const item of items) {
    const category = item.menuItem?.category?.name?.trim() || 'Uncategorized'
    groups.set(category, [...(groups.get(category) ?? []), item])
  }
  return [...groups].map(([category, groupedItems]) => ({ category, items: groupedItems }))
}

function groupReceiptItemsByReadyTime(items: POSOrder['orderItems']) {
  const groups = new Map<string, POSOrder['orderItems']>()
  for (const item of items) {
    const readyTime = String((item as any).__splitSlotLabel ?? (item as any).slotLabel ?? '').trim()
    const key = readyTime || ''
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups].map(([readyTime, groupedItems]) => ({ readyTime, items: groupedItems }))
}

function hasReadyTimeGroups(items: POSOrder['orderItems']) {
  return items.some((item) => String((item as any).__splitSlotLabel ?? (item as any).slotLabel ?? '').trim())
}

function receiptItemBaseTotal(item: POSOrder['orderItems'][number], receiver = false) {
  const extrasPerItem = Array.isArray(item.modifiers)
    ? item.modifiers.reduce((sum: number, option: any) => sum + Number(option?.priceDelta ?? 0) * Math.max(1, Number(option?.quantity) || 1), 0)
    : 0
  const base = Number(item.unitPrice) - extrasPerItem
  return (receiver ? base : Math.max(0, base)) * Math.max(1, Number(item.quantity) || 1)
}

export function detectPrinterCapabilities(): PrinterCapabilities {
  const nav = navigator as any
  return {
    systemPrint: typeof window !== 'undefined' && typeof window.print === 'function',
    webUsb: !!nav.usb,
    webSerial: !!nav.serial,
    webBluetooth: !!nav.bluetooth,
  }
}

export function buildReceiptHtml({ order, restaurant, payment, width, receiverDetails }: ReceiptPrintInput) {
  const totals = receiptTotals(order, payment)
  const receiptMoney = (amount: number) => money(amount, restaurant?.currency)
  const receiverReceipt = Array.isArray(receiverDetails)
  const itemAmount = (amount: number) => receiverReceipt ? amount.toFixed(2) : receiptMoney(amount)
  const logo = logoUrl(restaurant)
  const address = [
    restaurant?.address?.address1,
    restaurant?.address?.address2,
    restaurant?.address?.city,
    restaurant?.address?.country,
  ].filter(Boolean).join(', ')
  const takenAt = new Date(order.openedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const takenDate = new Date(order.openedAt).toLocaleDateString(i18n.language)
  const renderItemGroups = (items: POSOrder['orderItems']) => groupReceiptItems(items).map((group) => `
      <div class="category">${escapeHtml(group.category)}</div>
      ${group.items.map((item) => `<div class="row item-row">
        <span class="item-name">${escapeHtml(itemQuantityLabel(item))} ${escapeHtml(item.menuItem?.name ?? translateUi("Item"))}${item.variant ? ` (${escapeHtml(item.variant.name)})` : ''}</span>
        <span class="item-total">${itemAmount(receiptItemBaseTotal(item, receiverReceipt))}</span>
      </div>
      ${receiptItemOptions(item).map((option) => `<div class="row extra-row"><span>└ ${escapeHtml(option.label)}</span><span>${option.price ? `+${itemAmount(option.price)}` : translateUi("Included")}</span></div>`).join('')}
      `).join('')}
    `).join('')
  const groupedItemsMarkup = hasReadyTimeGroups(totals.items)
    ? groupReceiptItemsByReadyTime(totals.items).map((timeGroup) => `${timeGroup.readyTime ? `<div class="category">${escapeHtml(timeGroup.readyTime)}</div>` : ''}${renderItemGroups(timeGroup.items)}`).join('')
    : renderItemGroups(totals.items)

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(translateUi("Receipt"))} ${escapeHtml(order.documentId)}</title>
  <style>
    @page { size: ${width} auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      width: ${width};
      margin: 0 auto;
      color: #111;
      background: #fff;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
      font-size: 15px;
      line-height: 1.45;
    }
    .receipt { padding: 2mm; }
    .center { text-align: center; }
    .logo { max-width: ${width === '58mm' ? '42mm' : '58mm'}; max-height: 24mm; object-fit: contain; margin: 0 auto 6px; display: block; }
    .name { font-size: 22px; font-weight: 900; }
    .muted { color: #444; }
    .divider { border-top: 1px dashed #111; margin: 8px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .category { font-size: 15px; font-weight: 900; margin-top: 8px; text-transform: uppercase; }
    .item-row { font-size: 18px; font-weight: 900; line-height: 1.3; margin: 2px 0; padding-left: 10px; }
    .item-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .item-total { white-space: nowrap; font-weight: 900; }
    .extra-row { font-size: 15px; font-weight: 700; line-height: 1.35; padding-left: 22px; }
    .total { font-size: 20px; font-weight: 900; margin-top: 4px; }
    .small { font-size: 13px; }
    @media print {
      body { width: ${width}; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      ${logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="" />` : `<div class="name">${escapeHtml(restaurant?.name ?? translateUi("Restaurant"))}</div>`}
      ${address ? `<div class="muted small">${escapeHtml(address)}</div>` : ''}
      ${restaurant?.phone ? `<div class="muted small">${escapeHtml(restaurant.phone)}</div>` : ''}
    </div>
    <div class="divider"></div>
    <div class="row item-row"><span>${escapeHtml(translateUi("ORDER"))} #${escapeHtml(receiptOrderNumber(order))}</span><span>${escapeHtml(takenAt)}</span></div>
    <div class="center small">${escapeHtml(takenDate)}</div>
    ${(receiverDetails ?? []).map(line => `<div class="small">${escapeHtml(line)}</div>`).join('')}
    <div class="divider"></div>
    ${groupedItemsMarkup}
    <div class="divider"></div>
    <div class="row total"><span>${escapeHtml(translateUi("Total"))}</span><span>${receiptMoney(totals.total)}</span></div>
    <div class="divider"></div>
    <div class="row"><span>${escapeHtml(translateUi("Paid"))}</span><span>${receiptMoney(totals.paidTotal)}</span></div>
    ${payment?.change ? `<div class="row"><span>${escapeHtml(translateUi("Change due"))}</span><span>${receiptMoney(payment.change)}</span></div>` : ''}
    ${payment?.tenderType ? `<div class="row"><span>${escapeHtml(translateUi("Tender"))}</span><span>${escapeHtml(translateUi(String(payment.tenderType).replace('_', ' ')))}</span></div>` : ''}
    <div class="divider"></div>
  </div>
</body>
</html>`
}

function buildKitchenTicketHtml(input: ReceiptPrintInput) {
  const { order, restaurant, width } = input
  const takenAt = new Date(order.openedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const takenDate = new Date(order.openedAt).toLocaleDateString(i18n.language)
  const items = (order.orderItems ?? []).filter((item) => item.status !== 'voided')
  const serviceHeading = order.table?.name ? `${translateUi("TABLE")} ${order.table.name}` : order.serviceMode === 'takeaway' ? translateUi("TAKEAWAY") : ''
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page{size:${width} auto;margin:3mm}*{box-sizing:border-box}body{width:${width};margin:0 auto;color:#000;background:#fff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:18px;line-height:1.3}.receipt{padding:2mm}.center{text-align:center}.header{font-size:28px;font-weight:900}.meta{display:flex;justify-content:space-between;font-size:22px;font-weight:900;margin:8px 0}.divider{border-top:2px dashed #000;margin:9px 0}.category{font-size:17px;font-weight:900;margin-top:10px;text-transform:uppercase}.item{font-size:22px;font-weight:900;padding-left:10px;margin-top:2px}.extra{font-size:17px;font-weight:700;padding-left:24px}.note{border:2px solid #000;margin:5px 0 0 10px;padding:4px;font-size:18px;font-weight:900}
  </style></head><body><div class="receipt"><div class="center header">${escapeHtml(translateUi("KITCHEN"))}</div><div class="meta"><span>#${escapeHtml(receiptOrderNumber(order))}</span><span>${escapeHtml(takenAt)}</span></div><div class="center">${escapeHtml(takenDate)}</div>${(input.receiverDetails ?? []).map(line => `<div class="note">${escapeHtml(line)}</div>`).join('')}${serviceHeading ? `<div class="center header">${escapeHtml(serviceHeading)}</div>` : ''}<div class="divider"></div>${groupReceiptItems(items).map((group) => `<div class="category">${escapeHtml(group.category)}</div>${group.items.map((item) => `<div class="item">${escapeHtml(itemQuantityLabel(item))} ${escapeHtml(item.menuItem?.name ?? translateUi("Item"))}${item.variant ? ` — ${escapeHtml(item.variant.name)}` : ''}</div>${receiptItemOptions(item, true).map((option) => `<div class="extra">└ ${escapeHtml(option.label)}</div>`).join('')}${item.notes ? `<div class="note">${escapeHtml(translateUi("NOTE"))}: ${escapeHtml(item.notes)}</div>` : ''}`).join('')}`).join('')}<div class="divider"></div><div class="center">${escapeHtml(restaurant?.name ?? '')}</div></div></body></html>`
}

export function buildReceiptText(input: ReceiptPrintInput) {
  const { order, restaurant, payment } = input
  const totals = receiptTotals(order, payment)
  const receiptMoney = (amount: number) => money(amount, restaurant?.currency)
  const lineWidth = input.width === '58mm' ? 32 : 42
  const takenAt = new Date(order.openedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const takenDate = new Date(order.openedAt).toLocaleDateString(i18n.language)
  const center = (s: string) => s.padStart(Math.max(0, Math.floor((lineWidth + s.length) / 2))).slice(0, lineWidth)
  const divider = '-'.repeat(lineWidth)
  const row = (left: string, right: string) => {
    const l = left.slice(0, Math.max(1, lineWidth - right.length - 1))
    return `${l}${' '.repeat(Math.max(1, lineWidth - l.length - right.length))}${right}`
  }

  const lines = [
    center(restaurant?.name ?? translateUi("Restaurant")),
    ...(restaurant?.phone ? [restaurant.phone] : []),
    divider,
    row(`${translateUi("ORDER")} #${receiptOrderNumber(order)}`, takenAt),
    center(takenDate),
    ...(input.receiverDetails ?? []),
    divider,
    ...(hasReadyTimeGroups(totals.items)
      ? groupReceiptItemsByReadyTime(totals.items).flatMap((timeGroup) => [
        ...(timeGroup.readyTime ? [timeGroup.readyTime] : []),
        ...groupReceiptItems(timeGroup.items).flatMap((group) => group.items.flatMap((item) => [
          row(`  ${itemQuantityLabel(item)} ${item.menuItem?.name ?? translateUi("Item")}`, receiptMoney(receiptItemBaseTotal(item, !!input.receiverDetails))),
          ...(item.variant ? [`  ${item.variant.name}`] : []),
          ...receiptItemOptions(item).map((option) => row(`    ${option.label}`, option.price ? `+${receiptMoney(option.price)}` : translateUi("Included"))),
        ])),
      ])
      : groupReceiptItems(totals.items).flatMap((group) => [
      group.category,
      ...group.items.flatMap((item) => [
        row(`  ${itemQuantityLabel(item)} ${item.menuItem?.name ?? translateUi("Item")}`, receiptMoney(receiptItemBaseTotal(item, !!input.receiverDetails))),
        ...(item.variant ? [`  ${item.variant.name}`] : []),
        ...receiptItemOptions(item).map((option) => row(`    ${option.label}`, option.price ? `+${receiptMoney(option.price)}` : translateUi("Included"))),
      ]),
    ])),
    divider,
    row(translateUi("Total"), receiptMoney(totals.total)),
    divider,
    row(translateUi("Paid"), receiptMoney(totals.paidTotal)),
    ...(payment?.change ? [row(translateUi("Change due"), receiptMoney(payment.change))] : []),
    ...(payment?.tenderType ? [row(translateUi("Tender"), translateUi(String(payment.tenderType).replace('_', ' ')))] : []),
    divider,
  ]

  return lines.join('\n')
}

function buildKitchenTicketText(input: ReceiptPrintInput) {
  const { order } = input
  const width = input.width === '58mm' ? 32 : 42
  const divider = '='.repeat(width)
  const time = new Date(order.openedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const date = new Date(order.openedAt).toLocaleDateString(i18n.language)
  const service = order.table?.name ? `${translateUi("TABLE")} ${order.table.name}` : order.serviceMode === 'takeaway' ? translateUi("TAKEAWAY") : ''
  const items = (order.orderItems ?? []).filter((item) => item.status !== 'voided')
  const groups = hasReadyTimeGroups(items) ? groupReceiptItemsByReadyTime(items).flatMap((timeGroup) => [
    ...(timeGroup.readyTime ? [timeGroup.readyTime] : []),
    ...groupReceiptItems(timeGroup.items).flatMap((group) => [group.category, ...group.items.flatMap((item) => [`  ${itemQuantityLabel(item)} ${item.menuItem?.name ?? translateUi("Item")}${item.variant ? ` - ${item.variant.name}` : ''}`, ...receiptItemOptions(item, true).map((option) => `    + ${option.label}`), ...(item.notes ? [`  ${translateUi("NOTE")}: ${item.notes}`] : [])])]),
  ]) : groupReceiptItems(items).flatMap((group) => [group.category, ...group.items.flatMap((item) => [`  ${itemQuantityLabel(item)} ${item.menuItem?.name ?? translateUi("Item")}${item.variant ? ` - ${item.variant.name}` : ''}`, ...receiptItemOptions(item, true).map((option) => `    + ${option.label}`), ...(item.notes ? [`  ${translateUi("NOTE")}: ${item.notes}`] : [])])])
  return [translateUi("KITCHEN").padStart(Math.floor((width + 7) / 2)), divider, `${translateUi("ORDER")} #${receiptOrderNumber(order)}  ${time}`, date, ...(input.receiverDetails ?? []), ...(service ? [service] : []), divider, ...groups, divider].join('\n')
}

function escposBytes(text: string) {
  const init = [0x1b, 0x40]
  const feedAndCut = [0x0a, 0x0a, 0x1d, 0x56, 0x00]
  return new Uint8Array([...init, ...Array.from(encoder.encode(text)), ...feedAndCut])
}

async function visualReceiptBytes(input: ReceiptPrintInput) {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  Object.assign(iframe.style, { position: 'fixed', left: '-10000px', top: '0', width: input.width, height: '1px', border: '0', background: '#fff' })
  document.body.appendChild(iframe)
  try {
    await new Promise<void>((resolvePromise, reject) => {
      iframe.onload = () => resolvePromise()
      iframe.onerror = () => reject(new Error(translateUi("Could not render receipt")))
      iframe.srcdoc = input.kind === 'kitchen' ? buildKitchenTicketHtml(input) : buildReceiptHtml(input)
    })
    const frameDocument = iframe.contentDocument
    const receipt = frameDocument?.querySelector('.receipt') as HTMLElement | null
    if (!receipt) throw new Error(translateUi("Receipt layout did not render"))
    await frameDocument?.fonts?.ready
    const images = Array.from(receipt.querySelectorAll('img'))
    await Promise.all(images.map((image) => image.complete ? Promise.resolve() : new Promise<void>((resolvePromise) => { image.onload = () => resolvePromise(); image.onerror = () => resolvePromise() })))
    const targetWidth = input.width === '58mm' ? 384 : 576
    const sourceWidth = Math.max(1, receipt.getBoundingClientRect().width)
    const canvas = await html2canvas(receipt, { backgroundColor: '#ffffff', scale: targetWidth / sourceWidth, useCORS: true, logging: false })
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error(translateUi("Receipt image conversion failed"))
    const image = context.getImageData(0, 0, canvas.width, canvas.height)
    return await packRasterOffThread(image.data, canvas.width, canvas.height)
  } finally {
    iframe.remove()
  }
}

async function visualReceiptBitmap(input: ReceiptPrintInput): Promise<{ data: string; width: number }> {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  Object.assign(iframe.style, { position: 'fixed', left: '-10000px', top: '0', width: input.width, height: '1px', border: '0', background: '#fff' })
  document.body.appendChild(iframe)
  try {
    await new Promise<void>((resolvePromise, reject) => {
      iframe.onload = () => resolvePromise()
      iframe.onerror = () => reject(new Error(translateUi("Could not render receipt")))
      iframe.srcdoc = input.kind === 'kitchen' ? buildKitchenTicketHtml(input) : buildReceiptHtml(input)
    })
    const frameDocument = iframe.contentDocument
    const receipt = frameDocument?.querySelector('.receipt') as HTMLElement | null
    if (!receipt) throw new Error(translateUi("Receipt layout did not render"))
    await frameDocument?.fonts?.ready
    const images = Array.from(receipt.querySelectorAll('img'))
    await Promise.all(images.map((image) => image.complete ? Promise.resolve() : new Promise<void>((resolve) => { image.onload = () => resolve(); image.onerror = () => resolve() })))
    const width = input.width === '58mm' ? 384 : 576
    const sourceWidth = Math.max(1, receipt.getBoundingClientRect().width)
    const canvas = await html2canvas(receipt, { backgroundColor: '#ffffff', scale: width / sourceWidth, useCORS: true, logging: false })
    return { data: canvas.toDataURL('image/png'), width }
  } finally {
    iframe.remove()
  }
}

async function printWithBuiltin(input: ReceiptPrintInput) {
  const nativePrinter = getNativePrinterBridge()
  if (!nativePrinter?.printBuiltinBitmap) throw new Error(translateUi("Built-in Sunmi printing requires the Ordevo Android APK."))
  const bitmap = await visualReceiptBitmap(input)
  await nativePrinter.printBuiltinBitmap(bitmap.data, bitmap.width)
  return 'Built-in Sunmi printer'
}

function packRasterOnThread(pixels: Uint8ClampedArray, width: number, imageHeight: number) {
  const widthBytes = Math.ceil(width / 8)
  const output: number[] = [0x1b, 0x40]
  const chunkHeight = 192
  for (let chunkY = 0; chunkY < imageHeight; chunkY += chunkHeight) {
    const height = Math.min(chunkHeight, imageHeight - chunkY)
    output.push(0x1d, 0x76, 0x30, 0x00, widthBytes & 0xff, (widthBytes >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff)
    for (let y = 0; y < height; y++) for (let byteX = 0; byteX < widthBytes; byteX++) {
      let value = 0
      for (let bit = 0; bit < 8; bit++) {
        const x = byteX * 8 + bit
        if (x >= width) continue
        const offset = ((chunkY + y) * width + x) * 4
        const luminance = pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114
        if (pixels[offset + 3] > 32 && luminance < 190) value |= 0x80 >> bit
      }
      output.push(value)
    }
  }
  output.push(0x0a, 0x0a, 0x1d, 0x56, 0x00)
  return new Uint8Array(output)
}

async function packRasterOffThread(pixels: Uint8ClampedArray, width: number, height: number): Promise<Uint8Array> {
  if (typeof Worker === 'undefined') return packRasterOnThread(pixels, width, height)
  const workerSource = `self.onmessage=function(event){const p=new Uint8ClampedArray(event.data.pixels),w=event.data.width,h=event.data.height,wb=Math.ceil(w/8),out=[27,64],ch=192;for(let cy=0;cy<h;cy+=ch){const hh=Math.min(ch,h-cy);out.push(29,118,48,0,wb&255,wb>>8&255,hh&255,hh>>8&255);for(let y=0;y<hh;y++)for(let bx=0;bx<wb;bx++){let v=0;for(let b=0;b<8;b++){const x=bx*8+b;if(x>=w)continue;const i=((cy+y)*w+x)*4,l=p[i]*.299+p[i+1]*.587+p[i+2]*.114;if(p[i+3]>32&&l<190)v|=128>>b}out.push(v)}}out.push(10,10,29,86,0);const bytes=new Uint8Array(out);self.postMessage(bytes.buffer,[bytes.buffer])}`
  let worker: Worker | null = null
  let workerUrl = ''
  try {
    workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    worker = new Worker(workerUrl)
    const copy = pixels.slice()
    return await new Promise<Uint8Array>((resolvePromise, reject) => {
      worker!.onmessage = (event) => resolvePromise(new Uint8Array(event.data))
      worker!.onerror = () => reject(new Error(translateUi("Receipt worker failed")))
      worker!.postMessage({ pixels: copy.buffer, width, height }, [copy.buffer])
    })
  } catch {
    return packRasterOnThread(pixels, width, height)
  } finally {
    worker?.terminate()
    if (workerUrl) URL.revokeObjectURL(workerUrl)
  }
}

export async function printWithSystemDialog(input: ReceiptPrintInput) {
  const receiptWindow = window.open('', 'pos-receipt-print', 'width=420,height=720')
  if (!receiptWindow) throw new Error(translateUi("Popup blocked. Allow popups to print receipts."))
  receiptWindow.document.write(input.kind === 'kitchen' ? buildKitchenTicketHtml(input) : buildReceiptHtml(input))
  receiptWindow.document.close()
  receiptWindow.focus()
  setTimeout(() => receiptWindow.print(), 250)
}

export class PrinterDeliveryError extends Error {
  public readonly delivery: 'not_sent' | 'uncertain'

  constructor(message: string, delivery: 'not_sent' | 'uncertain') {
    super(message)
    this.delivery = delivery
    this.name = 'PrinterDeliveryError'
  }
}

async function readEscPosStatus(device: any, outEndpoint: number, inEndpoint: number) {
  const query = async (n: number) => {
    const sent = await device.transferOut(outEndpoint, new Uint8Array([0x10, 0x04, n]))
    if (sent.status !== 'ok') throw new Error(translateUi("Printer status request failed"))
    const response = await device.transferIn(inEndpoint, 1)
    if (response.status !== 'ok' || !response.data?.byteLength) throw new Error(translateUi("Printer did not return status"))
    return response.data.getUint8(0)
  }
  const printer = await query(1)
  const offline = await query(2)
  const paper = await query(4)
  return {
    offline: Boolean(printer & 0x08),
    coverOpen: Boolean(offline & 0x04),
    error: Boolean(offline & 0x08) || Boolean(offline & 0x20) || Boolean(offline & 0x40),
    paperOut: Boolean(paper & 0x20) || Boolean(paper & 0x40),
  }
}

async function sendWebUsbBytes(bytes: Uint8Array, allowPrompt = true) {
  const nav = navigator as any
  if (!nav.usb) throw new PrinterDeliveryError('WebUSB is not supported by this browser', 'not_sent')
  const knownDevices = typeof nav.usb.getDevices === 'function' ? await nav.usb.getDevices() : []
  const device = knownDevices[0]
    ?? (allowPrompt ? await nav.usb.requestDevice({ filters: [{ classCode: 7 }] }) : null)
  if (!device) throw new PrinterDeliveryError('USB printer is disconnected', 'not_sent')
  let transferStarted = false
  let interfaceNumber: number | null = null
  try {
    await device.open()
    if (!device.configuration) await device.selectConfiguration(1)
    const iface = device.configuration.interfaces.find((candidate: any) =>
      candidate.alternates.some((alt: any) => alt.endpoints.some((ep: any) => ep.direction === 'out')),
    )
    if (!iface) throw new Error(translateUi("No writable USB printer interface found"))
    interfaceNumber = iface.interfaceNumber
    await device.claimInterface(interfaceNumber)
    const alternate = iface.alternates.find((alt: any) => alt.endpoints.some((ep: any) => ep.direction === 'out'))
    if (!alternate) throw new Error(translateUi("No writable USB printer endpoint found"))
    if (iface.alternate?.alternateSetting !== alternate.alternateSetting) {
      await device.selectAlternateInterface(interfaceNumber, alternate.alternateSetting)
    }
    const endpoint = alternate.endpoints.find((ep: any) => ep.direction === 'out')
    const inputEndpoint = alternate.endpoints.find((ep: any) => ep.direction === 'in')
    let statusSupported = false
    if (inputEndpoint) {
      try {
        const before = await readEscPosStatus(device, endpoint.endpointNumber, inputEndpoint.endpointNumber)
        statusSupported = true
        if (before.paperOut) throw new PrinterDeliveryError('Printer is out of paper', 'not_sent')
        if (before.coverOpen) throw new PrinterDeliveryError('Printer cover is open', 'not_sent')
        if (before.offline || before.error) throw new PrinterDeliveryError('Printer is offline or has an error', 'not_sent')
      } catch (error) {
        if (error instanceof PrinterDeliveryError) throw error
        // Some USB firmware exposes an IN endpoint but does not route ESC/POS
        // status through it. Printing remains available but is unverified.
      }
    }
    transferStarted = true
    const transfer = await device.transferOut(endpoint.endpointNumber, bytes)
    if (transfer.status !== 'ok' || Number(transfer.bytesWritten ?? bytes.length) < bytes.length) {
      throw new PrinterDeliveryError('USB printer accepted only part of the ticket', 'uncertain')
    }
    if (inputEndpoint && statusSupported) {
      const after = await readEscPosStatus(device, endpoint.endpointNumber, inputEndpoint.endpointNumber)
      if (after.paperOut) throw new PrinterDeliveryError('Paper ran out while printing; check the kitchen ticket', 'uncertain')
      if (after.coverOpen || after.offline || after.error) throw new PrinterDeliveryError('Printer reported an error after receiving the ticket', 'uncertain')
    }
    return {
      label: device.productName || device.manufacturerName || 'USB printer',
      statusVerified: statusSupported,
    }
  } catch (error) {
    if (error instanceof PrinterDeliveryError) throw error
    throw new PrinterDeliveryError(
      error instanceof Error ? error.message : 'USB printer failed',
      transferStarted ? 'uncertain' : 'not_sent',
    )
  } finally {
    if (interfaceNumber !== null) await device.releaseInterface(interfaceNumber).catch(() => undefined)
    await device.close().catch(() => undefined)
  }
}

async function printWithWebUsb(input: ReceiptPrintInput) {
  return sendWebUsbBytes(
    await visualReceiptBytes(input),
    (input as PrintReceiptOptions).allowUsbPrompt !== false,
  )
}

async function printWithWebSerial(input: ReceiptPrintInput) {
  const nav = navigator as any
  if (!nav.serial) throw new Error(translateUi("WebSerial is not supported by this browser"))
  const knownPorts = typeof nav.serial.getPorts === 'function' ? await nav.serial.getPorts() : []
  const port = knownPorts[0] ?? await nav.serial.requestPort()
  await port.open({ baudRate: 9600 })
  const writer = port.writable?.getWriter()
  if (!writer) throw new Error(translateUi("Serial printer is not writable"))
    await writer.write(escposBytes(input.kind === 'kitchen' ? buildKitchenTicketText(input) : buildReceiptText(input)))
  writer.releaseLock()
  await port.close()
  return 'Serial printer'
}

async function printWithNetwork(input: ReceiptPrintInput) {
  const printer = usePOSPrinterStore.getState()
  const textReceipt = input.kind === 'kitchen' ? buildKitchenTicketText(input) : buildReceiptText(input)
  const bytes = printer.networkPrintMode === 'visual' ? await visualReceiptBytes(input) : escposBytes(textReceipt)
  return sendNetworkBytes(bytes)
}

const ESC_POS_CUT = [0x0a, 0x0a, 0x1d, 0x56, 0x00]

function stripTrailingCut(bytes: Uint8Array) {
  if (bytes.length < ESC_POS_CUT.length) return bytes
  const start = bytes.length - ESC_POS_CUT.length
  return ESC_POS_CUT.every((value, index) => bytes[start + index] === value)
    ? bytes.slice(0, start)
    : bytes
}

function appendSingleCut(bytes: Uint8Array) {
  const body = stripTrailingCut(bytes)
  const output = new Uint8Array(body.length + ESC_POS_CUT.length)
  output.set(body)
  output.set(ESC_POS_CUT, body.length)
  return output
}

async function sendNetworkBytes(bytes: Uint8Array, jobType = 'pos-receipt') {
  const printer = usePOSPrinterStore.getState()
  const finalBytes = appendSingleCut(bytes)
  let binary = ''
  for (const byte of finalBytes) binary += String.fromCharCode(byte)
  const nativePrinter = getNativePrinterBridge()
  if (nativePrinter?.printEscPos) {
    await nativePrinter.printEscPos(printer.networkHost, printer.networkPort, btoa(binary), false)
    return `Network printer ${printer.networkHost}:${printer.networkPort}`
  }
  const companion = getLocalRecorderConfig()
  const response = await fetch(`${companion.agentUrl.replace(/\/$/, '')}/printers/print`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(companion.apiKey ? { 'x-ordevo-recorder-key': companion.apiKey } : {}) },
    body: JSON.stringify({ host: printer.networkHost, port: printer.networkPort, data: btoa(binary), jobType }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(translateUi(payload.error || "") || translateUi("Network printer failed ({{value0}})", { value0: response.status }))
  return `Network printer ${printer.networkHost}:${printer.networkPort}`
}

export async function printReceiptPair(kitchen: PrintReceiptOptions, customer: PrintReceiptOptions): Promise<string> {
  if (kitchen.method === 'webusb' && customer.method === 'webusb') {
    const kitchenBytes = await visualReceiptBytes({ ...kitchen, kind: 'kitchen' })
    const customerBytes = await visualReceiptBytes({ ...customer, kind: 'customer' })
    const combined = new Uint8Array(kitchenBytes.length + customerBytes.length)
    combined.set(kitchenBytes, 0)
    combined.set(customerBytes, kitchenBytes.length)
    return (await sendWebUsbBytes(combined)).label
  }
  if (kitchen.method !== 'network' || customer.method !== 'network') {
    await printReceipt(kitchen)
    return printReceipt(customer)
  }
  const printer = usePOSPrinterStore.getState()
  const kitchenBytes = printer.networkPrintMode === 'visual'
    ? await visualReceiptBytes({ ...kitchen, kind: 'kitchen' })
    : escposBytes(buildKitchenTicketText({ ...kitchen, kind: 'kitchen' }))
  const customerBytes = printer.networkPrintMode === 'visual'
    ? await visualReceiptBytes({ ...customer, kind: 'customer' })
    : escposBytes(buildReceiptText({ ...customer, kind: 'customer' }))
  const combined = new Uint8Array(kitchenBytes.length + customerBytes.length)
  combined.set(kitchenBytes, 0)
  combined.set(customerBytes, kitchenBytes.length)
  return sendNetworkBytes(combined, 'checkout-pair')
}

export async function printReceipt(options: PrintReceiptOptions): Promise<string> {
  if (options.method === 'builtin') return printWithBuiltin(options)
  if (options.method === 'network') return printWithNetwork(options)
  if (options.method === 'webusb') return (await printWithWebUsb(options)).label
  if (options.method === 'webserial') return printWithWebSerial(options)
  await printWithSystemDialog(options)
  return 'System print dialog'
}

export async function printPlainText(text: string, method: POSPrinterMethod): Promise<string> {
  const bytes = escposBytes(text)
  if (method === 'network') return sendNetworkBytes(bytes, 'pos-expense-report')
  if (method === 'webusb') return (await sendWebUsbBytes(bytes, false)).label
  if (method === 'webserial') {
    const nav = navigator as any
    const ports = typeof nav.serial?.getPorts === 'function' ? await nav.serial.getPorts() : []
    if (!ports[0]) throw new Error(translateUi("Serial printer is disconnected"))
    const port = ports[0]; await port.open({ baudRate: 9600 }); const writer = port.writable?.getWriter()
    if (!writer) throw new Error(translateUi("Serial printer is not writable"))
    await writer.write(bytes); writer.releaseLock(); await port.close(); return 'Serial printer'
  }
  throw new Error(translateUi("Automatic remote printing requires a connected USB, serial, or network printer"))
}

export async function printReceiptWithVerification(options: PrintReceiptOptions): Promise<{
  label: string
  verification: 'printer-status' | 'transport-only' | 'user-dialog'
}> {
  if (options.method === 'webusb') {
    const result = await printWithWebUsb(options)
    return { label: result.label, verification: result.statusVerified ? 'printer-status' : 'transport-only' }
  }
  if (options.method === 'system') {
    await printWithSystemDialog(options)
    return { get label() { return translateUi("System print dialog") }, verification: 'user-dialog' }
  }
  return { label: await printReceipt(options), verification: 'transport-only' }
}

export function downloadReceiptHtml(input: ReceiptPrintInput) {
  const blob = new Blob([buildReceiptHtml(input)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `receipt-${input.order.documentId}.html`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
