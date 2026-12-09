import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useMemo, useState } from 'react'
import { Eye, Ruler } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { useUpdateReceiptLayouts, type ReceiptLayoutDefinition } from '@/lib/queries/useRestaurants'

type PreviewLayout = 'compact_kitchen' | 'customer_detail' | 'large_text_compact'

type ReceiptLayoutPreviewProps = {
  restaurant?: {
    documentId?: string
    name?: string
    currency?: string
    phone?: string
    ticketLogo?: { url?: string } | null
    receiptLayouts?: ReceiptLayoutDefinition[]
    activeReceiptLayoutId?: string | null
  } | null
}

const DEFAULT_LAYOUTS: ReceiptLayoutDefinition[] = [
  { id: 'compact-kitchen', name: 'Compact kitchen ticket', paperWidthMm: 40, renderer: 'native-v1', template: 'large_text_compact_prices', config: { contentWidthPx: 264, fontSizePx: 20, lineHeightPx: 23, paddingPx: 8, ruleThicknessPx: 2, showLogo: true } },
  { id: 'customer-detail', name: 'Customer detail', paperWidthMm: 40, renderer: 'native-v1', template: 'classic', config: { contentWidthPx: 264, fontSizePx: 20, lineHeightPx: 23, paddingPx: 8, ruleThicknessPx: 2, showLogo: true } },
  { id: 'large-text-compact', name: 'Large text compact', paperWidthMm: 40, renderer: 'native-v1', template: 'large_text', config: { contentWidthPx: 264, fontSizePx: 23, lineHeightPx: 26, paddingPx: 8, ruleThicknessPx: 2, showLogo: true } },
]

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('it-IT', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `€${amount.toFixed(2)}`
  }
}

function Rule({ strong = false }: { strong?: boolean }) {
  useUiLanguage()

  return <div className={strong ? 'my-[2mm] border-t-[1.5px] border-black' : 'my-[1.4mm] border-t border-dashed border-black/70'} />
}

function PriceRow({ label, price, bold = false, indent = false }: { label: string; price: string; bold?: boolean; indent?: boolean }) {
  useUiLanguage()

  return (
    <div className={`grid grid-cols-[1fr_auto] items-start gap-[1.5mm] ${bold ? 'font-bold' : ''}`}>
      <span className={indent ? 'pl-[2mm]' : ''}>{label}</span>
      <span className="whitespace-nowrap text-right">{price}</span>
    </div>
  )
}

function CompactKitchenReceipt({ restaurantName, currency }: { restaurantName: string; currency: string }) {
  useUiLanguage()

  return (
    <>
      <div className="text-center text-[9px] font-bold uppercase tracking-tight">{restaurantName}</div>
      <div className="mt-[2mm] text-center text-[13px] font-black">{translateUi("DELIVERY N: 33")}</div>
      <div className="text-center text-[12px] font-black">{translateUi("FOR: 22:30")}</div>
      <div className="mt-[1mm] text-right text-[6px]">17.11.2026</div>
      <Rule />
      <div className="text-[9px] font-black">GHIRARDELLI</div>
      <div>SCHIOPETTI 9</div>
      <div>PONCARALE</div>
      <div>TEL: 351 915 1303</div>
      <Rule />
      <div className="grid grid-cols-3 gap-x-[1mm] text-[6px] leading-[1.15]">
        <span>BAB:0</span><span>BIB:2</span><span>MEZ:0</span>
        <span>PAN:0</span><span>PAT:0</span><span>PIZ:2</span>
        <span>SCH:0</span><span>S.G:0</span><span />
      </div>
      <Rule strong />
      <div className="space-y-[0.7mm] text-[8px] leading-[1.05]">
        <PriceRow label="1 MARGHERITA" price={money(6, currency)} bold />
        <PriceRow label="+ PEPERONI" price={money(1.5, currency)} indent />
        <PriceRow label="1 MARGHERITA" price={money(6, currency)} bold />
        <PriceRow label="+ ZUCCA" price={money(1.5, currency)} indent />
        <PriceRow label="+ SALAMELLA" price={money(1.5, currency)} indent />
        <PriceRow label="+ GORGONZOLA" price={money(1.2, currency)} indent />
        <PriceRow label="2 COCA ZERO" price={money(4, currency)} bold />
        <PriceRow label="TUTTE TAGLIATE" price={money(0, currency)} indent />
      </div>
      <Rule strong />
      <div className="text-[5px]">ORA: 22:20 · 17.11.2026 · OP: ADMIN</div>
      <div className="mt-[2mm] space-y-[0.7mm] text-[10px] leading-none">
        <PriceRow label="CONSEGNA" price={money(1.5, currency)} />
        <PriceRow label="TOTALE" price={money(23.2, currency)} bold />
      </div>
      <Barcode />
      <div className="mt-[2mm] text-center text-[5px] leading-tight">
        IMPASTI ARTIGIANALI<br />Integrale · Kamut · Verace<br />Senza lievito solo su ordinazione
      </div>
      <QrPlaceholder />
    </>
  )
}

function CustomerDetailReceipt({ restaurantName, currency }: { restaurantName: string; currency: string }) {
  useUiLanguage()

  return (
    <>
      <div className="text-center text-[10px] font-black">{restaurantName}</div>
      <div className="mt-[1mm] text-center text-[8px] font-bold">CONSEGNA #033</div>
      <Rule strong />
      <div><b>Quando:</b> 22:30</div>
      <div><b>Nome:</b> Ghirardelli</div>
      <div><b>Telefono:</b> +39 351 915 1303</div>
      <div><b>Indirizzo:</b> Via Schiopetti 9, Poncarale</div>
      <Rule />
      <div className="text-[7px] font-black">PIZZE</div>
      <div className="mt-[1mm] space-y-[1mm]">
        <PriceRow label="1x Margherita" price={money(6, currency)} bold />
        <div className="pl-[2mm]">+ Peperoni {money(1.5, currency)}</div>
        <PriceRow label="1x Margherita" price={money(6, currency)} bold />
        <div className="pl-[2mm]">+ Zucca {money(1.5, currency)}<br />+ Salamella {money(1.5, currency)}<br />+ Gorgonzola {money(1.2, currency)}</div>
        <PriceRow label="2x Coca Zero" price={money(4, currency)} bold />
      </div>
      <Rule strong />
      <PriceRow label="Consegna" price={money(1.5, currency)} />
      <PriceRow label="TOTALE" price={money(23.2, currency)} bold />
      <div className="mt-[3mm] text-center text-[6px]">Scansiona per navigare:</div>
      <QrPlaceholder />
    </>
  )
}

function LargeTextReceipt({ restaurantName, currency }: { restaurantName: string; currency: string }) {
  useUiLanguage()

  return (
    <>
      <div className="text-[11px] font-black">{restaurantName}</div>
      <div className="text-[9px] font-black underline">RIEPILOGO ORDINE #033</div>
      <div className="text-[6px]">17/11/2026, 22:20 · consegna</div>
      <Rule />
      <div className="text-[8px] font-black">GHIRARDELLI</div>
      <div className="text-[7px]">Via Schiopetti 9, Poncarale</div>
      <Rule />
      <div className="space-y-[1mm] text-[8px] leading-tight">
        <PriceRow label="1x Margherita" price={money(6, currency)} bold />
        <div className="pl-[1mm] font-bold">PEPERONI (+{money(1.5, currency)})</div>
        <PriceRow label="1x Margherita" price={money(6, currency)} bold />
        <div className="pl-[1mm] font-bold">ZUCCA · SALAMELLA<br />GORGONZOLA (+{money(4.2, currency)})</div>
        <PriceRow label="2x Coca Zero" price={money(4, currency)} bold />
      </div>
      <Rule strong />
      <PriceRow label="TOTALE" price={money(23.2, currency)} bold />
      <QrPlaceholder />
    </>
  )
}

function Barcode() {
  useUiLanguage()

  return (
    <div className="mx-auto mt-[3mm] flex h-[7mm] w-[28mm] items-stretch justify-center gap-[0.45mm]">
      {[1, 3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1].map((width, index) => (
        <span key={index} className="block bg-black" style={{ width: `${width * 0.22}mm` }} />
      ))}
    </div>
  )
}

function QrPlaceholder() {
  useUiLanguage()

  const cells = useMemo(() => Array.from({ length: 81 }, (_, index) => ((index * 17 + Math.floor(index / 9) * 7) % 11) < 5), [])
  return (
    <div className="mx-auto mt-[2mm] grid h-[12mm] w-[12mm] grid-cols-9 border border-black bg-white p-[0.5mm]">
      {cells.map((filled, index) => <span key={index} className={filled ? 'bg-black' : 'bg-white'} />)}
    </div>
  )
}

export function ReceiptLayoutPreview({ restaurant }: ReceiptLayoutPreviewProps) {
  useUiLanguage()

  const backendLayouts = restaurant?.receiptLayouts?.length ? restaurant.receiptLayouts : DEFAULT_LAYOUTS
  const [savedLayouts, setSavedLayouts] = useState(backendLayouts)
  useEffect(() => setSavedLayouts(backendLayouts), [restaurant?.receiptLayouts])
  const initialId = restaurant?.activeReceiptLayoutId && savedLayouts.some(item => item.id === restaurant.activeReceiptLayoutId)
    ? restaurant.activeReceiptLayoutId
    : savedLayouts[0].id
  const [selectedId, setSelectedId] = useState(initialId)
  const [magnified, setMagnified] = useState(true)
  const saveLayouts = useUpdateReceiptLayouts()
  const selected = savedLayouts.find(item => item.id === selectedId) ?? savedLayouts[0]
  const layout: PreviewLayout = selected.template === 'classic' ? 'customer_detail' : selected.template === 'large_text' ? 'large_text_compact' : 'compact_kitchen'
  const restaurantName = restaurant?.name?.trim() || "L'Amalfitana"
  const currency = restaurant?.currency?.trim().toUpperCase() || 'EUR'
  const updateConfig = (key: keyof ReceiptLayoutDefinition['config'], value: number | boolean | 'default' | 'lamalfitana_style' | 'lamalfitana_exact') => {
    setSavedLayouts(current => current.map(item => item.id === selected.id
      ? { ...item, config: { ...item.config, [key]: value } }
      : item))
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-[var(--color-accent-amber)]" />
          {translateUi("40mm receipt preview")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <label className="space-y-1.5">
            <span className="block text-sm font-medium text-[var(--color-text-secondary)]">{translateUi("Layout")}</span>
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-accent-amber)]"
            >
              {savedLayouts.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={magnified} onChange={event => setMagnified(event.target.checked)} />
            {translateUi("Magnify 2×")}</label>
        </div>
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <label className="space-y-1 text-sm text-[var(--color-text-secondary)]">
            <span>{translateUi("Layout name")}</span>
            <input value={selected.name} onChange={event => setSavedLayouts(current => current.map(item => item.id === selected.id ? { ...item, name: event.target.value } : item))} className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3" />
          </label>
          <label className="space-y-1 text-sm text-[var(--color-text-secondary)]">
            <span>{translateUi("Content structure")}</span>
            <select value={selected.template} onChange={event => setSavedLayouts(current => current.map(item => item.id === selected.id ? { ...item, template: event.target.value as ReceiptLayoutDefinition['template'] } : item))} className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3">
              <option value="classic">{translateUi("Classic customer")}</option>
              <option value="category_grouped">{translateUi("Category grouped")}</option>
              <option value="category_grouped_prices">{translateUi("Category grouped + prices")}</option>
              <option value="large_text">{translateUi("Large text")}</option>
              <option value="large_text_compact_prices">{translateUi("Compact + prices")}</option>
              <option value="per_uncountable_qty">{translateUi("Quantity based")}</option>
              <option value="fish_market">{translateUi("Fish market")}</option>
            </select>
          </label>
          <button type="button" className="self-end rounded-[var(--radius-md)] border border-[var(--color-border-default)] px-4 py-2 text-sm" onClick={() => {
            const copy = { ...selected, id: `layout-${Date.now()}`, name: `${selected.name} copy`, config: { ...selected.config } }
            setSavedLayouts(current => [...current, copy])
            setSelectedId(copy.id)
          }}>{translateUi("Duplicate layout")}</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-sm text-[var(--color-text-secondary)]">
            <span>{translateUi("Native composition")}</span>
            <select
              value={selected.config.preset ?? 'default'}
              onChange={event => updateConfig('preset', event.target.value as 'default' | 'lamalfitana_style' | 'lamalfitana_exact')}
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3"
            >
              <option value="default">{translateUi("Standard line renderer")}</option>
              <option value="lamalfitana_style">{translateUi("L'Amalfitana style (generic)")}</option>
              <option value="lamalfitana_exact">{translateUi("L'Amalfitana exact 384-dot")}</option>
            </select>
          </label>
          {([
            ['Font size', 'fontSizePx', 14, 34],
            ['Line height', 'lineHeightPx', 16, 42],
            ['Content width', 'contentWidthPx', 200, 384],
            ['Padding', 'paddingPx', 0, 24],
            ['Border thickness', 'ruleThicknessPx', 1, 5],
          ] as const).map(([label, key, min, max]) => (
            <label key={key} className="space-y-1 text-sm text-[var(--color-text-secondary)]">
              <span>{label}: {selected.config[key]}px</span>
              <input className="w-full" type="range" min={min} max={max} value={selected.config[key]} onChange={event => updateConfig(key, Number(event.target.value))} />
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={selected.config.showLogo} onChange={event => updateConfig('showLogo', event.target.checked)} />
            {translateUi("Print restaurant logo")}</label>
        </div>

        <div className="overflow-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[#d8d4ca] p-6">
          <div className="mx-auto w-fit">
            <div className="mb-2 flex items-center justify-center gap-1 text-[10px] font-medium text-black/60">
              <Ruler className="h-3 w-3" /> {" "}{translateUi("40mm paper width")}</div>
            <div>
              <div
                className="bg-[#fffef8] font-mono text-black shadow-xl"
                style={{ width: '40mm', zoom: magnified ? 2 : 1, padding: `${selected.config.paddingPx / 3.78}px`, fontSize: `${selected.config.fontSizePx / 3}px`, lineHeight: selected.config.lineHeightPx / selected.config.fontSizePx }}
              >
                {selected.config.showLogo && restaurant?.ticketLogo?.url ? <img src={restaurant.ticketLogo.url} alt="" className="mx-auto mb-2 max-h-[10mm] max-w-full object-contain grayscale" /> : null}
                {layout === 'compact_kitchen' && <CompactKitchenReceipt restaurantName={restaurantName} currency={currency} />}
                {layout === 'customer_detail' && <CustomerDetailReceipt restaurantName={restaurantName} currency={currency} />}
                {layout === 'large_text_compact' && <LargeTextReceipt restaurantName={restaurantName} currency={currency} />}
              </div>
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={saveLayouts.isPending}
          onClick={() => restaurant?.documentId && saveLayouts.mutate({ documentId: restaurant.documentId, receiptLayouts: savedLayouts, activeReceiptLayoutId: selectedId })}
          className="rounded-[var(--radius-md)] bg-[var(--color-accent-amber)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
        >
          {saveLayouts.isPending ? translateUi("Saving…") : translateUi("Save layouts and device selection")}
        </button>
        <p className="text-xs text-[var(--color-text-muted)]">
          {translateUi("The receipt itself is rendered at 40mm. Magnification only affects the on-screen preview, not the saved or printed layout.")}</p>
      </CardContent>
    </Card>
  )
}
