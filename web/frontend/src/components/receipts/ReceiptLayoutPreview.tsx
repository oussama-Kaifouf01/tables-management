import { useMemo, useState } from 'react'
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
  { id: 'compact-kitchen', name: 'Compact kitchen ticket', paperWidthMm: 40, renderer: 'bitmap-v1', template: 'large_text_compact_prices' },
  { id: 'customer-detail', name: 'Customer detail', paperWidthMm: 40, renderer: 'bitmap-v1', template: 'classic' },
  { id: 'large-text-compact', name: 'Large text compact', paperWidthMm: 40, renderer: 'bitmap-v1', template: 'large_text' },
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
  return <div className={strong ? 'my-[2mm] border-t-[1.5px] border-black' : 'my-[1.4mm] border-t border-dashed border-black/70'} />
}

function PriceRow({ label, price, bold = false, indent = false }: { label: string; price: string; bold?: boolean; indent?: boolean }) {
  return (
    <div className={`grid grid-cols-[1fr_auto] items-start gap-[1.5mm] ${bold ? 'font-bold' : ''}`}>
      <span className={indent ? 'pl-[2mm]' : ''}>{label}</span>
      <span className="whitespace-nowrap text-right">{price}</span>
    </div>
  )
}

function CompactKitchenReceipt({ restaurantName, currency }: { restaurantName: string; currency: string }) {
  return (
    <>
      <div className="text-center text-[9px] font-bold uppercase tracking-tight">{restaurantName}</div>
      <div className="mt-[2mm] text-center text-[13px] font-black">DELIVERY N: 33</div>
      <div className="text-center text-[12px] font-black">FOR: 22:30</div>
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
  return (
    <div className="mx-auto mt-[3mm] flex h-[7mm] w-[28mm] items-stretch justify-center gap-[0.45mm]">
      {[1, 3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1].map((width, index) => (
        <span key={index} className="block bg-black" style={{ width: `${width * 0.22}mm` }} />
      ))}
    </div>
  )
}

function QrPlaceholder() {
  const cells = useMemo(() => Array.from({ length: 81 }, (_, index) => ((index * 17 + Math.floor(index / 9) * 7) % 11) < 5), [])
  return (
    <div className="mx-auto mt-[2mm] grid h-[12mm] w-[12mm] grid-cols-9 border border-black bg-white p-[0.5mm]">
      {cells.map((filled, index) => <span key={index} className={filled ? 'bg-black' : 'bg-white'} />)}
    </div>
  )
}

export function ReceiptLayoutPreview({ restaurant }: ReceiptLayoutPreviewProps) {
  const savedLayouts = restaurant?.receiptLayouts?.length ? restaurant.receiptLayouts : DEFAULT_LAYOUTS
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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-[var(--color-accent-amber)]" />
          40mm receipt preview
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <label className="space-y-1.5">
            <span className="block text-sm font-medium text-[var(--color-text-secondary)]">Layout</span>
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
            Magnify 2×
          </label>
        </div>

        <div className="overflow-auto rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[#d8d4ca] p-6">
          <div className="mx-auto w-fit">
            <div className="mb-2 flex items-center justify-center gap-1 text-[10px] font-medium text-black/60">
              <Ruler className="h-3 w-3" /> 40mm paper width
            </div>
            <div>
              <div
                className="bg-[#fffef8] px-[2.2mm] py-[3mm] font-mono text-[7px] leading-[1.12] text-black shadow-xl"
                style={{ width: '40mm', zoom: magnified ? 2 : 1 }}
              >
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
          {saveLayouts.isPending ? 'Saving…' : 'Save layouts and device selection'}
        </button>
        <p className="text-xs text-[var(--color-text-muted)]">
          The receipt itself is rendered at 40mm. Magnification only affects the on-screen preview, not the saved or printed layout.
        </p>
      </CardContent>
    </Card>
  )
}
