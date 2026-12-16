import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useState, useMemo, useCallback, memo, useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft, Search, CreditCard, X, Users, UtensilsCrossed, WifiOff, Minus, Plus, StickyNote, Check, Scale, Puzzle, ChevronRight, Scissors } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Modal } from '@/components/ui/Modal'
import { POSCheckoutModal } from './POSCheckoutModal'
import { POSVisualKeyboard, POSVisualKeyboardField, POSVisualNumpadField } from './POSVisualInput'
import { cn } from '@/lib/utils'
import {
  usePOSOrders,
  usePOSOrder,
  useCreatePOSOrder,
  useVoidOrder,
  useRemoveOrderItem,
  useAddOrderItem,
  useUpdateOrderItemQty,
  useUpdateOrderItem,
  useSplitOrderItem,
  useMenuCategories,
  useMenuItems,
  TAX_CLASS_RATE,
} from '@/lib/queries/usePOS'
import { usePOSPreferencesStore, getPOSRestaurantPreferences, type POSOrderTypeKey, type POSOrderTypeOption } from '@/lib/store/usePOSPreferencesStore'
import { useAppStore } from '@/lib/store/useAppStore'
import { formatPOSMoney, usePOSCurrency } from '@/lib/pos/currency'
import { searchMenuItems } from '@/lib/pos/menuSearch'
import type { MenuItem, MenuModifier, POSOrder, POSOrderItem, POSServiceMode } from '@/lib/types/pos'
import { toast } from 'sonner'
import { useNetworkStore } from '@/lib/store/useNetworkStore'
import { hasPOSPermission } from '@/lib/pos/permissions'

// ── Colour palette for product tiles (one colour per category) ────────────────

const TILE_COLORS = [
  'bg-orange-500 active:bg-orange-400',
  'bg-rose-500   active:bg-rose-400',
  'bg-violet-600 active:bg-violet-500',
  'bg-blue-600   active:bg-blue-500',
  'bg-teal-600   active:bg-teal-500',
  'bg-emerald-600 active:bg-emerald-500',
  'bg-lime-600   active:bg-lime-500',
  'bg-amber-500  active:bg-amber-400',
  'bg-pink-600   active:bg-pink-500',
  'bg-sky-600    active:bg-sky-500',
  'bg-indigo-600 active:bg-indigo-500',
  'bg-red-600    active:bg-red-500',
]

const ORDER_STATUS_COLOR: Record<string, string> = {
  open:           'bg-green-500/15 text-green-400',
  sent:           'bg-amber-500/15 text-amber-400',
  partially_paid: 'bg-amber-500/15 text-amber-400',
  paid:           'bg-blue-500/15 text-blue-400',
  voided:         'bg-zinc-500/15 text-[var(--color-text-muted)]',
  closed:         'bg-zinc-500/15 text-[var(--color-text-muted)]',
}

const SERVICE_MODE_LABEL: Record<'table' | 'counter' | 'takeaway', string> = {
  table: 'Table service',
  counter: 'Counter sale',
  takeaway: 'Takeaway',
}

function orderTypeToServiceMode(key: POSOrderTypeKey, fallback: POSServiceMode): POSServiceMode {
  if (key === 'takeaway' || key === 'glovo') return 'takeaway'
  return fallback === 'table' ? 'table' : 'counter'
}

function notePrefixForOrderType(option: POSOrderTypeOption | undefined) {
  if (!option || option.key === 'dine_in') return undefined
  return `Order type: ${option.label}`
}


function tileSwatch(color: string) {
  return color.split(/\s+/)[0] ?? 'bg-zinc-600'
}

type POSSelectedOption = {
  documentId?: string
  menuItemDocumentId?: string
  name: string
  group?: string
  priceDelta?: number
  quantity?: number
  notes?: string
  requiresNote?: boolean
}

function normalizeText(value: string | null | undefined) {
  return (value ?? '').trim().toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
}

function optionKey(option: POSSelectedOption) {
  return `${option.documentId ?? ''}:${option.menuItemDocumentId ?? ''}:${option.group ?? ''}:${option.name}:${option.priceDelta ?? 0}`
}

function selectedOptions(value: POSOrderItem['modifiers']): POSSelectedOption[] {
  return Array.isArray(value) ? value.filter((entry): entry is POSSelectedOption => !!entry && typeof entry === 'object' && typeof (entry as POSSelectedOption).name === 'string') : []
}

function modifierOption(modifier: MenuModifier): POSSelectedOption {
  const raw = modifier.name.trim()
  const requiresNote = /\(note obligatoire\)\s*$/i.test(raw)
  const clean = raw.replace(/\s*\(note obligatoire\)\s*$/i, '').trim()
  const [candidateGroup, ...rest] = clean.split(':')
  const name = rest.join(':').trim()
  return {
    documentId: modifier.documentId,
    name: name || clean,
    ...(name ? { group: candidateGroup.trim() } : {}),
    ...(modifier.priceDelta ? { priceDelta: modifier.priceDelta } : {}),
    ...(requiresNote ? { requiresNote: true } : {}),
  }
}

function relatedChildExtras(parent: MenuItem, allItems: MenuItem[]) {
  const parentCategoryValues = [parent.category?.documentId, parent.category?.name].map(normalizeText)
  const parentValues = [parent.documentId, parent.name].map(normalizeText)
  return allItems.filter((candidate) => candidate.orderRole === 'child_only' && candidate.isAvailable !== false && (
    (candidate.extraAppliesToCategories ?? []).some((target) => parentCategoryValues.includes(normalizeText(target))) ||
    (candidate.extraAppliesToItems ?? []).some((target) => parentValues.includes(normalizeText(target)))
  ))
}

function groupDuplicateTicketLines(items: POSOrderItem[]) {
  const byMenuItem = new Map<string, POSOrderItem[]>()
  for (const item of items) {
    const key = item.menuItem?.documentId ?? item.documentId
    const group = byMenuItem.get(key)
    if (group) group.push(item)
    else byMenuItem.set(key, [item])
  }
  const emitted = new Set<string>()
  return items.flatMap((item) => {
    const key = item.menuItem?.documentId ?? item.documentId
    if (emitted.has(key)) return []
    emitted.add(key)
    return byMenuItem.get(key) ?? [item]
  })
}

// ── Sub-components ────────────────────────────────────────────────────────────

const ProductTile = memo(function ProductTile({
  item,
  color,
  money,
  onTileClick,
}: {
  item: MenuItem
  color: string
  money: (amount: number) => string
  onTileClick: (item: MenuItem) => void
}) {
  useUiLanguage()

  return (
    <button
      type="button"
      onClick={() => onTileClick(item)}
      disabled={!item.isAvailable}
      aria-label={`${item.name}, ${money(item.basePrice)}${item.isAvailable ? '' : translateUi(", sold out")}`}
      className={[
        'relative flex min-h-[96px] touch-manipulation flex-col justify-end p-3 rounded-[var(--radius-md)] text-white select-none [contain:layout_paint] [content-visibility:auto] [contain-intrinsic-size:96px_128px]',
        'aspect-[4/3]',
        item.isAvailable ? `${color} cursor-pointer` : 'bg-zinc-700 opacity-40 cursor-not-allowed',
      ].join(' ')}
    >
      {item.category?.name && (
        <span className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-white/70 text-left truncate">
          {item.category.name}
        </span>
      )}
      <span className="font-semibold text-sm leading-tight line-clamp-2 text-left">{item.name}</span>
      <span className="mt-0.5 flex flex-wrap items-center gap-1 text-left text-xs text-white/75">
        <span>{money(item.basePrice)}</span>
        {item.activePromotion && (
          <>
            <span className="text-[10px] line-through text-white/55">
              {money(item.activePromotion.regularPrice)}
            </span>
            <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {item.activePromotion.label || translateUi("Promo")}
            </span>
          </>
        )}
      </span>
      {!item.isAvailable && (
        <span className="absolute inset-0 flex items-center justify-center text-xs font-medium text-white/60">
          {translateUi("Sold out")}</span>
      )}
    </button>
  )
})

const CategoryFilterButton = memo(function CategoryFilterButton({
  label,
  swatchClass,
  active,
  onClick,
}: {
  label: string
  swatchClass: string
  active: boolean
  onClick: () => void
}) {
  useUiLanguage()

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex min-h-11 min-w-0 items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 text-left text-xs font-semibold',
        active
          ? 'border-[var(--color-accent-amber)] bg-[var(--color-accent-amber-dim)] text-[var(--color-text-primary)]'
          : 'border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-default)] hover:text-[var(--color-text-primary)]',
      )}
    >
      <span className={cn('h-3 w-3 shrink-0 rounded-full ring-1 ring-white/20', swatchClass)} />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )
})

const OrderRow = memo(function OrderRow({
  item,
  selected,
  saving,
  color,
  money,
  onSelect,
  onQuantityChange,
  onEditNote,
  onEditWeight,
  onSplit,
  onExtraQuantityChange,
  onRemove,
}: {
  item: POSOrderItem
  selected: boolean
  saving: boolean
  color: string
  money: (amount: number) => string
  onSelect: () => void
  onQuantityChange: (quantity: number) => void
  onEditNote: () => void
  onEditWeight: () => void
  onSplit: () => void
  onExtraQuantityChange: (option: POSSelectedOption, quantity: number) => void
  onRemove: () => void
}) {
  useUiLanguage()

  const options = selectedOptions(item.modifiers)
  return (
    <div>
    <div
      data-pos-order-row
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      aria-pressed={selected}
      className={cn(
      'group flex min-h-12 items-stretch gap-1.5 pl-2 text-white [contain:layout_paint]',
      color,
      selected && 'brightness-125 shadow-[inset_5px_0_0_rgba(255,255,255,0.95)]',
    )}>
      <div className="min-w-0 flex-1 self-center whitespace-normal break-words py-1.5 text-sm font-bold leading-4 text-white">
        <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-white/80">{item.menuItem?.category?.name ?? translateUi("Uncategorized")}</span>
        <span className="mr-1 font-bold text-white/80">
          {item.weightGrams != null
            ? item.weightGrams % 1000 === 0 ? `${item.weightGrams / 1000} kg` : `${item.weightGrams} g`
            : `${item.quantity}×`}
        </span>
        {item.menuItem?.name}
        {item.variant && (
          <span className="ml-1 text-xs font-bold text-white/80">({item.variant.name})</span>
        )}
        {item.notes && (
          <span className="ml-1 text-xs font-bold italic text-white/80">{item.notes}</span>
        )}
      </div>
      <div
        className="flex min-h-12 shrink-0 self-stretch items-stretch bg-black/25"
        aria-label={translateUi("Controls for {{value0}}", { value0: item.menuItem?.name ?? translateUi("item") })}
      >
          {selected && item.quantity > 1 && item.weightGrams == null && (
            <button
              type="button"
              aria-label={translateUi("Split one {{value0}} into a separate line", { value0: item.menuItem?.name ?? translateUi("item") })}
              title={translateUi("Split one item into a separate line")}
              onClick={(event) => { event.stopPropagation(); onSplit() }}
              disabled={saving}
              className="flex min-h-12 w-11 touch-manipulation items-center justify-center border-r border-white/10 text-white hover:bg-white/15 disabled:opacity-40"
            >
              <Scissors className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            aria-label={item.quantity <= 1 ? translateUi("Remove {{value0}}", { value0: item.menuItem?.name ?? translateUi("item") }) : translateUi("Decrease item quantity")}
            onClick={(event) => {
              event.stopPropagation()
              if (item.quantity <= 1) onRemove()
              else onQuantityChange(item.quantity - 1)
            }}
            disabled={saving}
            className="flex min-h-12 w-11 touch-manipulation items-center justify-center border-r border-white/10 text-white hover:bg-white/15 disabled:opacity-40"
          >
            {item.quantity <= 1 ? <X className="h-5 w-5" /> : <Minus className="h-5 w-5" />}
          </button>
          {item.weightGrams == null && <button
            type="button"
            aria-label={translateUi("Increase item quantity")}
            onClick={(event) => {
              event.stopPropagation()
              onQuantityChange(item.quantity + 1)
            }}
            disabled={saving}
            className="flex min-h-12 w-11 touch-manipulation items-center justify-center border-r border-white/10 text-white hover:bg-white/15 disabled:opacity-40"
          >
            <Plus className="h-5 w-5" />
          </button>}
          <button
            type="button"
            aria-label={translateUi("Edit note for {{value0}}", { value0: item.menuItem?.name ?? translateUi("item") })}
            onClick={(event) => {
              event.stopPropagation()
              onEditNote()
            }}
            className={cn(
              'flex min-h-12 w-11 touch-manipulation items-center justify-center border-r border-white/10 text-white hover:bg-white/15',
              item.notes && 'text-white',
            )}
          >
            <StickyNote className="h-5 w-5" />
          </button>
          {item.weightGrams != null && (
            <button
              type="button"
              aria-label={translateUi("Confirm weighed amount for {{value0}}", { value0: item.menuItem?.name ?? translateUi("item") })}
              title={translateUi("Enter actual scale weight")}
              onClick={(event) => { event.stopPropagation(); onEditWeight() }}
              disabled={saving}
              className="flex min-h-12 w-11 touch-manipulation items-center justify-center border-r border-white/10 text-white hover:bg-white/15 disabled:opacity-50"
            >
              <Scale className="h-5 w-5" />
            </button>
          )}
      </div>
      <span className="self-center shrink-0 py-1.5 pr-2 text-center text-sm font-bold text-white">
        {money(item.unitPrice * item.quantity)}
        {item.weightIsEstimate && <span className="ml-1 text-[10px] font-semibold uppercase text-amber-400">{translateUi("est.")}</span>}
      </span>
    </div>
    {options.length > 0 && <div className="ml-4 border-l-2 border-white/20 pl-2">{options.map((option) => { const quantity = Math.max(1, Number(option.quantity) || 1); return <div key={optionKey(option)} className="flex min-h-6 items-center gap-1.5 py-0.5 text-[11px] font-bold text-[var(--color-text-secondary)]"><span className="min-w-0 flex-1 whitespace-normal break-words">└ {option.group ? `${option.group}: ` : ''}{option.name}{option.notes ? <span className="ml-1 font-bold italic text-[var(--color-text-muted)]">{option.notes}</span> : null}</span>{option.group ? <span className="text-[9px] font-bold text-[var(--color-text-muted)]">{translateUi("choice")}</span> : <><button type="button" disabled={saving} onClick={() => onExtraQuantityChange(option, quantity - 1)} className="h-5 w-5 rounded border border-[var(--color-border-default)]">{quantity <= 1 ? <X className="m-auto h-2.5 w-2.5"/> : <Minus className="m-auto h-2.5 w-2.5"/>}</button><b className="w-3 text-center">{quantity}</b><button type="button" disabled={saving} onClick={() => onExtraQuantityChange(option, quantity + 1)} className="h-5 w-5 rounded border border-[var(--color-border-default)]"><Plus className="m-auto h-2.5 w-2.5"/></button></>}</div>})}</div>}
    </div>
  )
})

/** Stable wrapper so each OrderRow gets a stable onRemove callback */
const OrderItemsList = memo(function OrderItemsList({
  items,
  orderDocumentId,
  selectedItemId,
  savingItem,
  money,
  categoryColors,
  onSelectItem,
  onQuantityChange,
  onEditNote,
  onEditWeight,
  onSplit,
  onExtraQuantityChange,
  onRemove,
}: {
  items: POSOrderItem[]
  orderDocumentId: string
  selectedItemId: string | null
  savingItem: boolean
  money: (amount: number) => string
  categoryColors: Map<string, string>
  onSelectItem: (documentId: string) => void
  onQuantityChange: (documentId: string, quantity: number) => void
  onEditNote: (documentId: string) => void
  onEditWeight: (documentId: string) => void
  onSplit: (documentId: string) => void
  onExtraQuantityChange: (documentId: string, option: POSSelectedOption, quantity: number) => void
  onRemove: (args: { documentId: string; orderDocumentId: string }) => void
}) {
  useUiLanguage()

  return (
    <>
      {items.map((item) => (
        <OrderRowWrapper
          key={item.documentId}
          item={item}
          orderDocumentId={orderDocumentId}
          selected={selectedItemId === item.documentId}
          savingItem={savingItem}
          money={money}
          color={item.menuItem?.category ? (categoryColors.get(item.menuItem.category.documentId) ?? 'bg-zinc-600 active:bg-zinc-500') : 'bg-zinc-600 active:bg-zinc-500'}
          onSelectItem={onSelectItem}
          onQuantityChange={onQuantityChange}
          onEditNote={onEditNote}
          onEditWeight={onEditWeight}
          onSplit={onSplit}
          onExtraQuantityChange={onExtraQuantityChange}
          onRemove={onRemove}
        />
      ))}
    </>
  )
})

const OrderRowWrapper = memo(function OrderRowWrapper({
  item,
  orderDocumentId,
  selected,
  savingItem,
  money,
  color,
  onSelectItem,
  onQuantityChange,
  onEditNote,
  onEditWeight,
  onSplit,
  onExtraQuantityChange,
  onRemove,
}: {
  item: POSOrderItem
  orderDocumentId: string
  selected: boolean
  savingItem: boolean
  money: (amount: number) => string
  color: string
  onSelectItem: (documentId: string) => void
  onQuantityChange: (documentId: string, quantity: number) => void
  onEditNote: (documentId: string) => void
  onEditWeight: (documentId: string) => void
  onSplit: (documentId: string) => void
  onExtraQuantityChange: (documentId: string, option: POSSelectedOption, quantity: number) => void
  onRemove: (args: { documentId: string; orderDocumentId: string }) => void
}) {
  useUiLanguage()

  const handleRemove = useCallback(
    () => onRemove({ documentId: item.documentId, orderDocumentId }),
    [item.documentId, orderDocumentId, onRemove],
  )
  const handleSelect = useCallback(() => onSelectItem(item.documentId), [item.documentId, onSelectItem])
  const handleQuantityChange = useCallback(
    (quantity: number) => onQuantityChange(item.documentId, quantity),
    [item.documentId, onQuantityChange],
  )
  const handleEditNote = useCallback(() => onEditNote(item.documentId), [item.documentId, onEditNote])
  const handleEditWeight = useCallback(() => onEditWeight(item.documentId), [item.documentId, onEditWeight])
  const handleSplit = useCallback(() => onSplit(item.documentId), [item.documentId, onSplit])
  const handleExtraQuantityChange = useCallback((option: POSSelectedOption, quantity: number) => onExtraQuantityChange(item.documentId, option, quantity), [item.documentId, onExtraQuantityChange])

  return (
    <OrderRow
      item={item}
      selected={selected}
      saving={savingItem}
      money={money}
      color={color}
      onSelect={handleSelect}
      onQuantityChange={handleQuantityChange}
      onEditNote={handleEditNote}
      onEditWeight={handleEditWeight}
      onSplit={handleSplit}
      onExtraQuantityChange={handleExtraQuantityChange}
      onRemove={handleRemove}
    />
  )
})

// ── Main terminal ─────────────────────────────────────────────────────────────

function OrderItemNoteModal({
  item,
  noteDraft,
  saving,
  onNoteDraftChange,
  onDone,
}: {
  item: POSOrderItem
  noteDraft: string
  saving: boolean
  onNoteDraftChange: (value: string) => void
  onDone: () => void
}) {
  useUiLanguage()

  return (
    <Modal open onClose={onDone} title={translateUi("Kitchen note · {{value0}}", { value0: item.menuItem?.name ?? translateUi("Item") })} size="full" className="h-[100dvh] rounded-none sm:h-[min(760px,94dvh)] sm:max-w-6xl">
      <div className="flex h-full flex-col gap-4">
        <textarea
          autoFocus
          value={noteDraft}
          onChange={(event) => onNoteDraftChange(event.target.value)}
          placeholder={translateUi("Add kitchen note...")}
          rows={3}
          className="min-h-20 max-h-36 resize-none rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-4 text-xl text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent-amber)]"
        />
        <POSVisualKeyboard value={noteDraft} onChange={onNoteDraftChange} className="flex-1 [&_button]:min-h-11 sm:[&_button]:min-h-14 sm:[&_button]:text-base" />
        <button type="button" disabled={saving} onClick={onDone} className="min-h-14 rounded-[var(--radius-md)] bg-[var(--color-accent-amber)] px-6 text-base font-bold text-black disabled:opacity-50">
          {saving ? translateUi("Saving…") : translateUi("Done")}
        </button>
        <p className="text-center text-xs text-[var(--color-text-muted)]">{translateUi("This note prints on the kitchen ticket only.")}</p>
      </div>
    </Modal>
  )
}

function POSItemOptionsModal({ item, money, saving, onClose, onConfirm }: {
  item: MenuItem | null
  money: (amount: number) => string
  saving: boolean
  onClose: () => void
  onConfirm: (variantId: string | undefined, options: POSSelectedOption[], weightGrams?: number) => void
}) {
  useUiLanguage()

  const availableModifiers = (item?.modifiers ?? []).filter((modifier) => modifier.isAvailable !== false).map(modifierOption)
  const grouped = new Map<string, POSSelectedOption[]>()
  availableModifiers.forEach((option) => option.group && grouped.set(option.group, [...(grouped.get(option.group) ?? []), option]))
  const [variantId, setVariantId] = useState<string | undefined>(item?.variants?.[0]?.documentId)
  const [options, setOptions] = useState<POSSelectedOption[]>([])
  const [weight, setWeight] = useState(String(item?.minimumWeightGrams ?? item?.estimatedWeightGramsPerPiece ?? 500))

  useEffect(() => {
    if (!item) return
    setVariantId(item.variants?.[0]?.documentId)
    setOptions([])
    setWeight(String(item.minimumWeightGrams ?? item.estimatedWeightGramsPerPiece ?? 500))
  }, [item?.documentId])

  if (!item) return null
  const requiredMissing = [...grouped].some(([group]) => !options.some((option) => option.group === group))
  const numericWeight = Number(weight)
  const weightInvalid = item.soldByWeight === true && (!Number.isInteger(numericWeight) || numericWeight < Math.max(1, item.minimumWeightGrams ?? 1))
  const variant = item.variants.find((candidate) => candidate.documentId === variantId)
  const optionsTotal = options.reduce((sum, option) => sum + Number(option.priceDelta ?? 0) * Math.max(1, Number(option.quantity) || 1), 0)
  const linePrice = (item.basePrice + Number(variant?.priceDelta ?? 0)) * (item.soldByWeight ? numericWeight / 1000 : 1) + optionsTotal

  const setRequired = (group: string, option: POSSelectedOption) => setOptions((current) => [
    ...current.filter((entry) => entry.group !== group),
    { ...option, group },
  ])

  return (
    <Modal open={!!item} onClose={onClose} title={item.name} size="xl" className="sm:h-[min(850px,94dvh)]">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
          <span className="font-semibold text-[var(--color-text-primary)]">{item.name}</span><ChevronRight className="h-3 w-3"/><span>{translateUi("Options")}</span><ChevronRight className="h-3 w-3"/><span>{translateUi("Confirm")}</span>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          {item.soldByWeight && <section><h3 className="mb-2 text-sm font-bold">{translateUi("Weight")}</h3><POSVisualNumpadField label={translateUi("Grams · minimum {{value0}} g", { value0: Math.max(1, item.minimumWeightGrams ?? 1) })} value={weight} onChange={setWeight} mode="integer" quickValues={[{label:'250 g',value:'250'},{label:'500 g',value:'500'},{label:'1 kg',value:'1000'}]} /></section>}
          {item.variants.length > 0 && <section><h3 className="mb-2 text-sm font-bold">{translateUi("Variant")}{" "}<span className="text-amber-400">{translateUi("· required")}</span></h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{item.variants.filter((entry) => entry.isAvailable !== false).map((entry) => <button key={entry.documentId} type="button" onClick={() => setVariantId(entry.documentId)} className={cn('min-h-16 rounded-[var(--radius-md)] border p-3 text-left', variantId === entry.documentId ? 'border-amber-400 bg-amber-400/10' : 'border-[var(--color-border-default)]')}><b className="block">{entry.name}</b><span className="text-xs text-[var(--color-text-muted)]">{entry.priceDelta ? `+${money(entry.priceDelta)}` : translateUi("Included")}</span></button>)}</div></section>}
          {[...grouped].map(([group, choices]) => <section key={group} className="rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] p-3"><h3 className="mb-2 text-sm font-bold">{group} <span className="text-amber-400">{translateUi("· choose one")}</span></h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{choices.map((choice) => { const active = options.some((entry) => entry.group === group && optionKey(entry) === optionKey({...choice, group})); return <button key={optionKey(choice)} type="button" onClick={() => setRequired(group, choice)} className={cn('min-h-14 rounded-[var(--radius-md)] border p-2 text-left text-sm', active ? 'border-amber-400 bg-amber-400/10' : 'border-[var(--color-border-default)]')}>{choice.name}{choice.priceDelta ? <small className="block text-[var(--color-text-muted)]">+{money(choice.priceDelta)}</small> : null}</button>})}</div></section>)}
        </div>
        <div className="flex items-center gap-3 border-t border-[var(--color-border-subtle)] pt-3"><div className="mr-auto"><span className="block text-xs text-[var(--color-text-muted)]">{translateUi("Line price")}</span><b className="text-xl">{Number.isFinite(linePrice) ? money(linePrice) : money(0)}</b></div><Button variant="secondary" onClick={onClose}>{translateUi("Cancel")}</Button><Button disabled={requiredMissing || weightInvalid || (item.variants.length > 0 && !variantId)} loading={saving} onClick={() => onConfirm(variantId, options, item.soldByWeight ? numericWeight : undefined)}>{translateUi("Add to order")}</Button></div>
      </div>
    </Modal>
  )
}

interface Props {
  tableDocumentId?: string | null
  tableName: string
  onBack: () => void
  serviceMode?: 'table' | 'counter' | 'takeaway'
  showBack?: boolean
  headerActions?: ReactNode
  slot?: { key: string; startAt: string; endAt: string; label: string }
  orderDocumentId?: string | null
}

export function POSTerminal({
  tableDocumentId = null,
  tableName,
  onBack,
  serviceMode = tableDocumentId ? 'table' : 'counter',
  showBack = true,
  headerActions,
  slot,
  orderDocumentId,
}: Props) {
  useUiLanguage()

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const currency = usePOSCurrency()
  const money = useCallback((amount: number) => formatPOSMoney(amount, currency), [currency])
  const [search, setSearch] = useState('')
  const [covers, setCovers] = useState(2)
  const [showCheckout, setShowCheckout] = useState(false)
  const [checkoutOrderDocumentId, setCheckoutOrderDocumentId] = useState<string | null>(null)
  const [optionsItem, setOptionsItem] = useState<MenuItem | null>(null)
  const [extrasMode, setExtrasMode] = useState(false)
  const [weightEditorItem, setWeightEditorItem] = useState<POSOrderItem | null>(null)
  const [weightDraft, setWeightDraft] = useState('')
  const localCoversEnabled = usePOSPreferencesStore((s) => s.coversEnabled)
  const coversEnabled = useMemo(() => {
    try {
      const device = JSON.parse(localStorage.getItem('ordevo_pos_device') ?? 'null')
      return device?.documentId ? device.trackCovers !== false : localCoversEnabled
    } catch { return localCoversEnabled }
  }, [localCoversEnabled])
  const isOnline = useNetworkStore((s) => s.isOnline)
  const restaurantId = useAppStore((s) => s.restaurantId)
  const restaurantPreferences = usePOSPreferencesStore((s) => s.restaurantPreferences)
  const restaurantPrefs = useMemo(
    () => getPOSRestaurantPreferences(restaurantPreferences, restaurantId),
    [restaurantPreferences, restaurantId],
  )
  const [selectedOrderType, setSelectedOrderType] = useState<POSOrderTypeKey>('dine_in')
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [optimisticQuantities, setOptimisticQuantities] = useState<Record<string, number>>({})
  const [optimisticallyRemoved, setOptimisticallyRemoved] = useState<Set<string>>(() => new Set())
  const pendingSelectionRef = useRef<string | null>(null)
  const lastAddedSelectionRef = useRef<{ menuItemId: string; variantId?: string; optionKeys: string[] } | null>(null)
  const creatingOrderRef = useRef<Promise<string | null> | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const enabledOrderTypeOptions = restaurantPrefs.orderTypeOptions.filter((option) => option.enabled)
  const orderTypeSelectorEnabled = restaurantPrefs.orderTypeToggleEnabled && enabledOrderTypeOptions.length > 0
  const selectedOrderTypeOption =
    enabledOrderTypeOptions.find((option) => option.key === selectedOrderType) ?? enabledOrderTypeOptions[0]
  const [noteEditorItemId, setNoteEditorItemId] = useState<string | null>(null)
  const effectiveServiceMode = orderTypeSelectorEnabled
    ? orderTypeToServiceMode(selectedOrderTypeOption?.key ?? 'dine_in', serviceMode)
    : serviceMode
  const orderTypeNote = orderTypeSelectorEnabled ? notePrefixForOrderType(selectedOrderTypeOption) : undefined

  // ── Data ──────────────────────────────────────────────────────────────────

  const localToday = useMemo(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  }, [])
  const { data: ordersResp } = usePOSOrders(localToday, { refetchInterval: 30_000 })
  const allOrders: POSOrder[] = (ordersResp as any)?.data ?? []

  const activeOrder = useMemo(() => {
    const candidates = allOrders
      .filter(
        (o) => {
          const isActive = o.status !== 'voided' && o.status !== 'paid' && o.status !== 'closed'
          if (!isActive) return false
          if (orderDocumentId && o.documentId !== orderDocumentId) return false
          if (slot && o.slotKey !== slot.key) return false
          if (effectiveServiceMode === 'table') return !!tableDocumentId && o.table?.documentId === tableDocumentId
          return (o.serviceMode ?? (o.table?.documentId ? 'table' : 'counter')) === effectiveServiceMode && !o.table?.documentId
        },
      )
      .sort((a, b) => (b.openedAt > a.openedAt ? 1 : -1))
    return candidates[0] ?? null
  }, [allOrders, effectiveServiceMode, tableDocumentId, slot, orderDocumentId])

  const { data: fullOrderResp } = usePOSOrder(activeOrder?.documentId ?? null)
  const order: POSOrder | null = (fullOrderResp as any)?.data ?? null

  const { data: catsResp } = useMenuCategories()
  const categories: any[] = (catsResp as any)?.data ?? []

  const { data: itemsResp, isLoading: categoryItemsLoading } = useMenuItems(selectedCategoryId)
  const categoryItems: MenuItem[] = (itemsResp as any)?.data ?? []
  const { data: allItemsResp, isLoading: allItemsLoading } = useMenuItems()
  const allItems: MenuItem[] = (allItemsResp as any)?.data ?? []
  const isSearching = search.trim().length > 0
  const itemsLoading = isSearching ? allItemsLoading : categoryItemsLoading

  // ── Mutations ─────────────────────────────────────────────────────────────

  const createOrder  = useCreatePOSOrder()
  const addItem      = useAddOrderItem()
  const updateQty    = useUpdateOrderItemQty()
  const updateItem   = useUpdateOrderItem()
  const splitItem    = useSplitOrderItem()
  const removeItem   = useRemoveOrderItem()
  const voidOrderMut = useVoidOrder()

  // ── Derived ───────────────────────────────────────────────────────────────

  const catColorMap = useMemo(() => {
    const m = new Map<string, string>()
    categories.forEach((c: any, i: number) => m.set(c.documentId, TILE_COLORS[i % TILE_COLORS.length]))
    return m
  }, [categories])

  const filteredItems = useMemo(() => {
    const source = isSearching ? searchMenuItems(allItems, search) : categoryItems
    return source.filter((item) => item.orderRole !== 'child_only')
  }, [allItems, categoryItems, isSearching, search])

  const menuById = useMemo(() => new Map(allItems.map((item) => [item.documentId, item])), [allItems])
  const orderItems = useMemo(() => {
    const activeItems = order?.orderItems?.filter((item) => item.status !== 'voided' && !optimisticallyRemoved.has(item.documentId)).map((item) => ({
      ...item,
      quantity: optimisticQuantities[item.documentId] ?? item.quantity,
      menuItem: menuById.get(item.menuItem?.documentId) ?? item.menuItem,
    })) ?? []
    return groupDuplicateTicketLines(activeItems)
  }, [menuById, optimisticQuantities, optimisticallyRemoved, order?.orderItems])
  const totalItemCount = orderItems.reduce((s, i) => s + i.quantity, 0)
  const grossTotal   = orderItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0)
  const serviceLabel = orderTypeSelectorEnabled && selectedOrderTypeOption
    ? selectedOrderTypeOption.label
    : SERVICE_MODE_LABEL[effectiveServiceMode]
  const orderCovers = coversEnabled ? covers : undefined
  const noteEditorItem = orderItems.find((item) => item.documentId === noteEditorItemId) ?? null
  const selectedOrderItem = orderItems.find((item) => item.documentId === selectedItemId) ?? null
  const selectedMenuItem = selectedOrderItem
    ? (allItems.find((item) => item.documentId === selectedOrderItem.menuItem.documentId) ?? selectedOrderItem.menuItem)
    : null
  const eligibleExtras = useMemo<POSSelectedOption[]>(() => {
    if (!selectedMenuItem) return []
    const direct = selectedMenuItem.modifiers
      .filter((modifier) => modifier.isAvailable !== false)
      .map(modifierOption)
      .filter((option) => !option.group)
    const children = relatedChildExtras(selectedMenuItem, allItems).map((extra) => ({
      menuItemDocumentId: extra.documentId,
      name: extra.name,
      priceDelta: extra.basePrice,
    }))
    return [...direct, ...children]
  }, [selectedMenuItem, allItems])
  const selectedHasExtras = eligibleExtras.length > 0

  useEffect(() => {
    if (!order?.orderItems) return
    setOptimisticQuantities((current) => Object.fromEntries(Object.entries(current).filter(([documentId, quantity]) => {
      const stored = order.orderItems.find((item) => item.documentId === documentId)
      return stored && stored.quantity !== quantity
    })))
    setOptimisticallyRemoved((current) => {
      const next = new Set([...current].filter((documentId) => order.orderItems.some((item) => item.documentId === documentId)))
      return next.size === current.size ? current : next
    })
  }, [order?.orderItems])

  useEffect(() => {
    if (!selectedOrderTypeOption && enabledOrderTypeOptions[0]) {
      setSelectedOrderType(enabledOrderTypeOptions[0].key)
    }
  }, [enabledOrderTypeOptions, selectedOrderTypeOption])

  useEffect(() => {
    if (selectedCategoryId === null && categories[0]?.documentId) {
      setSelectedCategoryId(categories[0].documentId)
    }
  }, [categories, selectedCategoryId])

  useEffect(() => {
    if (!orderItems.length) {
      setSelectedItemId(null)
      setNoteEditorItemId(null)
      return
    }
    const pendingSelection = pendingSelectionRef.current
    const lastAdded = lastAddedSelectionRef.current
    const matchingAdded = lastAdded ? [...orderItems].reverse().find((item) =>
      item.menuItem.documentId === lastAdded.menuItemId &&
      (item.variant?.documentId ?? undefined) === lastAdded.variantId &&
      JSON.stringify(selectedOptions(item.modifiers).map(optionKey).sort()) === JSON.stringify(lastAdded.optionKeys),
    ) : null
    if (pendingSelection) {
      if (orderItems.some((item) => item.documentId === pendingSelection)) {
        setSelectedItemId(pendingSelection)
        pendingSelectionRef.current = null
      }
    } else if (matchingAdded && (!selectedItemId || !orderItems.some((item) => item.documentId === selectedItemId))) {
      setSelectedItemId(matchingAdded.documentId)
      if (!matchingAdded.documentId.startsWith('temp-')) lastAddedSelectionRef.current = null
    } else if (selectedItemId && !orderItems.some((item) => item.documentId === selectedItemId)) {
      setSelectedItemId(null)
    }
    if (noteEditorItemId && !orderItems.some((item) => item.documentId === noteEditorItemId)) {
      setNoteEditorItemId(null)
    }
  }, [orderItems, selectedItemId, noteEditorItemId])

  useEffect(() => {
    if (noteEditorItem) setNoteDraft(noteEditorItem.notes ?? '')
  }, [noteEditorItem?.documentId, noteEditorItem?.notes])

  useEffect(() => {
    if (!selectedHasExtras) setExtrasMode(false)
  }, [selectedItemId, selectedHasExtras])

  // ── Handlers ──────────────────────────────────────────────────────────────

  const doAddItem = useCallback(
    async (item: MenuItem, variantId?: string, modifiers: POSSelectedOption[] = [], weightGrams?: number, forceNew = false) => {
      let orderId: string | null | undefined = activeOrder?.documentId

      if (!orderId) {
        try {
          if (!creatingOrderRef.current) {
            creatingOrderRef.current = createOrder
              .mutateAsync({ tableDocumentId, covers: orderCovers, serviceMode: effectiveServiceMode, notes: orderTypeNote, slotKey: slot?.key, slotStartAt: slot?.startAt, slotEndAt: slot?.endAt, slotLabel: slot?.label })
              .then((res: any) => res?.data?.documentId ?? null)
              .finally(() => { creatingOrderRef.current = null })
          }
          orderId = await creatingOrderRef.current
          if (!orderId) { toast.error(translateUi("Could not open order")); return }
        } catch {
          return
        }
      }

      // If a matching line already exists (same item + variant, not sent/voided),
      // increment its quantity instead of adding a duplicate row.
      const existingLine = order?.orderItems?.find(
        (oi) =>
          oi.status !== 'voided' &&
          oi.status !== 'sent' &&
          oi.status !== 'in_progress' &&
          oi.status !== 'ready' &&
          oi.status !== 'served' &&
          oi.menuItem?.documentId === item.documentId &&
          (oi.variant?.documentId ?? undefined) === (variantId ?? undefined) &&
          JSON.stringify(selectedOptions(oi.modifiers).map(optionKey).sort()) === JSON.stringify(modifiers.map(optionKey).sort()),
      )

      if (existingLine && !forceNew) {
        updateQty.mutate({ documentId: existingLine.documentId, quantity: existingLine.quantity + 1 })
        setSelectedItemId(existingLine.documentId)
        return
      }

      const variant    = variantId ? item.variants.find((v) => v.documentId === variantId) : null
      const optionTotal = modifiers.reduce((sum, option) => sum + Number(option.priceDelta ?? 0) * Math.max(1, Number(option.quantity) || 1), 0)
      const unitPrice  = (item.basePrice + (variant?.priceDelta ?? 0)) * (item.soldByWeight ? Number(weightGrams) / 1000 : 1) + optionTotal
      const taxRate    = TAX_CLASS_RATE[item.taxClass] ?? 0
      lastAddedSelectionRef.current = { menuItemId: item.documentId, variantId, optionKeys: modifiers.map(optionKey).sort() }

      addItem.mutate(
        {
          orderDocumentId:    orderId,
          menuItemDocumentId: item.documentId,
          menuItemSnapshot:   item,
          variantDocumentId:  variantId,
          quantity:  1,
          modifiers,
          weightGrams,
          weightIsEstimate: item.soldByWeight,
          unitPrice,
          taxRate,
        },
        {
          onSuccess: (res: any) => {
            const documentId = res?.data?.documentId
            if (documentId) {
              pendingSelectionRef.current = documentId
              setSelectedItemId(documentId)
            }
          },
          onError: (error: any) => {
            const message = String(error?.message ?? '')
            if (/capacity|slot|full|available/i.test(message)) {
              const label = activeOrder?.orderLabel ?? activeOrder?.orderNumber
              toast.error(translateUi('This item cannot be added to this slot'), { description: `${label ? `#${label} · ` : ''}${message}` })
              return
            }
            toast.error(message || translateUi('Could not add item'))
          },
        },
      )
    },
    [activeOrder, order, createOrder, addItem, updateQty, tableDocumentId, orderCovers, effectiveServiceMode, orderTypeNote],
  )

  const handleTileClick = useCallback(
    (item: MenuItem) => {
      if (!item.isAvailable) return
      const hasRequiredGroups = item.modifiers.some((modifier) => modifier.isAvailable !== false && modifierOption(modifier).group)
      if (item.variants.length > 0 || hasRequiredGroups || item.soldByWeight) {
        setOptionsItem(item)
        return
      }
      doAddItem(item)
    },
    [allItems, doAddItem],
  )

  const handleOrderItemQuantityChange = useCallback(
    (documentId: string, quantity: number) => {
      const current = orderItems.find((item) => item.documentId === documentId)
      if (!current) return
      setOptimisticQuantities((values) => ({ ...values, [documentId]: quantity }))
      updateItem.mutate({ documentId, patch: { quantity } })
    },
    [orderItems, updateItem],
  )

  const handleRemoveOrderItem = useCallback((args: { documentId: string; orderDocumentId: string }) => {
    setOptimisticallyRemoved((current) => new Set(current).add(args.documentId))
    removeItem.mutate(args, {
      onError: () => setOptimisticallyRemoved((current) => {
        const next = new Set(current)
        next.delete(args.documentId)
        return next
      }),
    })
  }, [removeItem])

  const handleOrderItemExtraQuantityChange = useCallback((documentId: string, option: POSSelectedOption, quantity: number, notes?: string) => {
    const target = orderItems.find((item) => item.documentId === documentId)
    if (!target) return
    const current = selectedOptions(target.modifiers)
    const key = optionKey(option)
    const next = quantity <= 0
      ? current.filter((entry) => optionKey(entry) !== key)
      : current.some((entry) => optionKey(entry) === key)
        ? current.map((entry) => optionKey(entry) === key ? { ...entry, quantity, ...(notes !== undefined ? { notes } : {}) } : entry)
        : [...current, { ...option, quantity, ...(notes !== undefined ? { notes } : {}) }]
    updateItem.mutate({ documentId, patch: { modifiers: next } })
  }, [orderItems, updateItem])

  const handleEditOrderItemNote = useCallback(
    (documentId: string) => {
      const item = orderItems.find((orderItem) => orderItem.documentId === documentId)
      setSelectedItemId(documentId)
      setNoteEditorItemId(documentId)
      setNoteDraft(item?.notes ?? '')
    },
    [orderItems],
  )

  const handleEditOrderItemWeight = useCallback((documentId: string) => {
    const item = orderItems.find((orderItem) => orderItem.documentId === documentId)
    if (!item || item.weightGrams == null) return
    setSelectedItemId(documentId)
    setWeightEditorItem(item)
    setWeightDraft(String(item.weightGrams))
  }, [orderItems])

  const handleSplitOrderItem = useCallback((documentId: string) => {
    splitItem.mutate({ documentId }, {
      onSuccess: (splitDocumentId) => {
        if (splitDocumentId) setSelectedItemId(splitDocumentId)
      },
    })
  }, [splitItem])

  const handleCloseNoteEditor = useCallback(() => {
    setNoteEditorItemId(null)
  }, [])

  const handleVoid = () => {
    if (!activeOrder) return
    if (!confirm(`Void entire order for ${tableName}?`)) return
    voidOrderMut.mutate(activeOrder.documentId, { onSuccess: onBack })
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="flex h-full select-none flex-col bg-[var(--color-bg-base)]"
      onContextMenu={(event) => event.preventDefault()}
    >

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-1.5 sm:px-4">
        {showBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] pr-3 border-r border-[var(--color-border-subtle)]"
          >
            <ArrowLeft className="h-4 w-4" />
            {translateUi("Tables")}</button>
        )}

        <span className="min-w-0 truncate font-semibold text-[var(--color-text-primary)]">{tableName}</span>
        {headerActions && <div className="shrink-0">{headerActions}</div>}
        {orderTypeSelectorEnabled && (
          <div
            className="flex shrink-0 items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-1"
            aria-label={translateUi("POS order type")}
          >
            {enabledOrderTypeOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={selectedOrderTypeOption?.key === option.key}
                disabled={!!activeOrder}
                onClick={() => setSelectedOrderType(option.key)}
                className={cn(
                  'rounded-[var(--radius-sm)] px-2 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-70',
                  selectedOrderTypeOption?.key === option.key
                    ? 'bg-[var(--color-accent-amber)] text-black'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        <span className="shrink-0 rounded-full bg-[var(--color-bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
          {serviceLabel}
        </span>

        {activeOrder && (
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ORDER_STATUS_COLOR[activeOrder.status] ?? ''}`}>
            {activeOrder.status.replace('_', ' ')}
          </span>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
          {!isOnline && (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-red-500/50 bg-red-500/15 text-red-500" role="status" aria-label={translateUi("Internet connection lost")} title={translateUi("Internet connection lost")}>
              <WifiOff className="h-4 w-4" />
            </span>
          )}
          {/* Covers stepper — only when no order yet */}
          {coversEnabled && !activeOrder && (
            <div className="flex items-center gap-1.5 text-sm">
              <Users className="h-4 w-4 text-[var(--color-text-muted)]" />
              <button
                type="button"
                onClick={() => setCovers((c) => Math.max(1, c - 1))}
                disabled={createOrder.isPending}
                aria-label={translateUi("Decrease covers")}
                className="h-6 w-6 rounded bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] text-base font-bold leading-none disabled:opacity-40 disabled:pointer-events-none"
              >
                −
              </button>
              <span className="w-5 text-center font-medium text-[var(--color-text-primary)]">{covers}</span>
              <button
                type="button"
                onClick={() => setCovers((c) => c + 1)}
                disabled={createOrder.isPending}
                aria-label={translateUi("Increase covers")}
                className="h-6 w-6 rounded bg-[var(--color-bg-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] text-base font-bold leading-none disabled:opacity-40 disabled:pointer-events-none"
              >
                +
              </button>
              <span className="hidden text-xs text-[var(--color-text-muted)] sm:inline">{translateUi("covers")}</span>
            </div>
          )}

          {activeOrder && !['paid', 'voided', 'closed'].includes(activeOrder.status) && (
            <button
              type="button"
              onClick={handleVoid}
              className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-accent-red)] px-2 py-1 rounded"
            >
              {translateUi("Void order")}</button>
          )}
        </div>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">

        {/* ── Left: order panel ─────────────────────────────────────────── */}
        <div className="w-full lg:w-[374px] xl:w-[418px] lg:shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] min-h-[140px] max-h-[42%] lg:max-h-none lg:min-h-0">

          <div className="shrink-0 border-b border-[var(--color-border-subtle)] px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{translateUi("Current ticket")}</p>
                <p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
                  {activeOrder ? tableName : translateUi("No open order")}
                </p>
                {activeOrder && (
                  <p className="text-sm font-bold text-[var(--color-accent-amber)]">
                    {translateUi("Order #")}{order?.orderLabel ?? activeOrder.orderLabel ?? order?.orderNumber ?? activeOrder.orderNumber ?? (activeOrder.status === 'open' ? '_' : translateUi("Pending"))}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-[var(--color-text-muted)]">{translateUi("Items")}</p>
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">{totalItemCount}</p>
              </div>
            </div>
          </div>

          {/* Items list */}
          <div className="flex-1 overflow-y-auto py-2">
            {!activeOrder ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
                <UtensilsCrossed className="h-10 w-10 text-[var(--color-text-muted)]" />
                <p className="text-sm text-[var(--color-text-muted)]">
                  {translateUi("Tap any product to open an order")}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={createOrder.isPending}
                  onClick={() =>
                    createOrder.mutate({
                      tableDocumentId,
                      covers: orderCovers,
                      serviceMode: effectiveServiceMode,
                      notes: orderTypeNote,
                      slotKey: slot?.key,
                      slotStartAt: slot?.startAt,
                      slotEndAt: slot?.endAt,
                      slotLabel: slot?.label,
                    })
                  }
                >
                  {coversEnabled ? translateUi("Open order ({{value0}} covers)", { value0: covers }) : translateUi("Open order")}
                </Button>
              </div>
            ) : orderItems.length === 0 ? (
              <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-muted)]">
                {translateUi("No items yet — tap a product")}</div>
            ) : (
              <OrderItemsList
                items={orderItems}
                orderDocumentId={order!.documentId}
                selectedItemId={selectedItemId}
                savingItem={updateItem.isPending || splitItem.isPending}
                money={money}
                categoryColors={catColorMap}
                onSelectItem={setSelectedItemId}
                onQuantityChange={handleOrderItemQuantityChange}
                onEditNote={handleEditOrderItemNote}
                onEditWeight={handleEditOrderItemWeight}
                onSplit={handleSplitOrderItem}
                onExtraQuantityChange={handleOrderItemExtraQuantityChange}
                onRemove={handleRemoveOrderItem}
              />
            )}
          </div>

          {noteEditorItem && (
            <OrderItemNoteModal
              item={noteEditorItem}
              noteDraft={noteDraft}
              saving={updateItem.isPending}
              onNoteDraftChange={setNoteDraft}
              onDone={() =>
                updateItem.mutate(
                  { documentId: noteEditorItem.documentId, patch: { notes: noteDraft.trim() } },
                  { onSuccess: handleCloseNoteEditor },
                )
              }
            />
          )}

          {/* Totals */}
          {activeOrder && (
            <div className="shrink-0 px-4 py-3 border-t border-[var(--color-border-subtle)]">
              <div className="flex justify-between text-base font-bold text-[var(--color-text-primary)]">
                <span>{translateUi("Total")}</span>
                <span>{money(grossTotal)}</span>
              </div>
              {orderItems.length > 0 && (
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                  {totalItemCount} {" "}{translateUi("item")}{totalItemCount !== 1 ? 's' : ''}
                  {coversEnabled && order?.covers ? translateUi(" · {{value0}} covers", { value0: order.covers }) : ''}
                </p>
              )}
            </div>
          )}

          {/* Action buttons */}
          {activeOrder && (
            <div className="shrink-0 flex flex-col gap-2 p-3 border-t border-[var(--color-border-subtle)] sm:flex-row">
              {hasPOSPermission('orders.pay') ? <Button
                className="w-full justify-center sm:flex-1"
                disabled={orderItems.length === 0 || activeOrder.status === 'voided'}
                onClick={() => {
                  setCheckoutOrderDocumentId(activeOrder.documentId)
                  setShowCheckout(true)
                }}
              >
                <CreditCard className="h-4 w-4" />
                {translateUi("Submit ·")}{" "}{money(grossTotal)}
              </Button> : <div className="w-full rounded-lg bg-[var(--color-bg-elevated)] p-3 text-center text-sm text-[var(--color-text-muted)]">{translateUi("Payment is restricted on this POS")}</div>}
            </div>
          )}
        </div>

        {/* ── Right: product catalogue ───────────────────────────────────── */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="shrink-0 flex flex-col gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{extrasMode ? translateUi("Eligible extras") : 'Menu'}</p>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                {extrasMode ? translateUi("{{value0}} · {{value1}} available", { value0: selectedOrderItem?.menuItem.name ?? '', value1: eligibleExtras.length }) : translateUi("{{value0}} item{{value1}}", { value0: filteredItems.length, value1: filteredItems.length !== 1 ? 's' : '' })}
              </p>
            </div>
            {!extrasMode && <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--color-text-muted)] pointer-events-none" />
              <POSVisualKeyboardField
                value={search}
                onChange={setSearch}
                placeholder={translateUi("Search items or categories...")}
                inputClassName="pl-8 text-xs"
              />
            </div>}
          </div>

          <div className="flex-1 flex min-h-0 min-w-0 flex-col xl:flex-row">
            <div
              data-testid="pos-category-rail"
              className="shrink-0 overflow-x-hidden overflow-y-auto border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-2 xl:w-44 xl:border-b-0 xl:border-r"
            >
              <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-1">
                <button
                  type="button"
                  disabled={!selectedHasExtras}
                  onClick={() => {
                    if (!selectedHasExtras) return
                    setExtrasMode((current) => !current)
                  }}
                  className={cn('flex min-h-14 touch-manipulation items-center gap-2 rounded-[var(--radius-md)] border px-3 text-left text-sm font-bold disabled:cursor-not-allowed disabled:border-[var(--color-border-subtle)] disabled:bg-[var(--color-bg-elevated)] disabled:text-[var(--color-text-muted)] disabled:opacity-50', extrasMode ? 'border-amber-400 bg-amber-400/15 text-amber-300' : 'border-amber-400/40 bg-amber-400/10 text-amber-300')}
                >
                  <Puzzle className="h-5 w-5 shrink-0" />
                  <span><span className="block">{translateUi("Extras")}</span><small className="block max-w-28 truncate font-normal text-[var(--color-text-muted)]">{selectedOrderItem?.menuItem.name ?? translateUi("Select an order item")}</small></span>
                </button>
                {categories.map((cat: any) => {
                  const color = catColorMap.get(cat.documentId) ?? 'bg-zinc-600 active:bg-zinc-500'
                  return (
                    <CategoryFilterButton
                      key={cat.documentId}
                      label={cat.name}
                      swatchClass={tileSwatch(color)}
                      active={selectedCategoryId === cat.documentId && !isSearching}
                      onClick={() => {
                        setExtrasMode(false)
                        setSelectedCategoryId(cat.documentId)
                        if (isSearching) setSearch('')
                      }}
                    />
                  )
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {!extrasMode && itemsLoading ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <Skeleton key={i} variant="rectangular" height={96} />
                  ))}
                </div>
              ) : extrasMode ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {eligibleExtras.map((option) => {
                    const picked = selectedOptions(selectedOrderItem?.modifiers ?? null).find((entry) => optionKey(entry) === optionKey(option))
                    const quantity = picked ? Math.max(1, Number(picked.quantity) || 1) : 0
                    return <div key={optionKey(option)} className={cn('flex min-h-20 flex-wrap items-center gap-2 rounded-[var(--radius-md)] border p-2', picked ? 'border-amber-400 bg-amber-400/10' : 'border-[var(--color-border-default)] bg-[var(--color-bg-surface)]')}><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">{option.name}</p><p className="text-[11px] text-[var(--color-text-muted)]">{option.priceDelta ? `+${money(option.priceDelta)}` : translateUi("Included")}</p></div><div className="flex shrink-0 items-center gap-1"><button type="button" disabled={!picked || updateItem.isPending} onClick={() => selectedOrderItem && handleOrderItemExtraQuantityChange(selectedOrderItem.documentId, option, quantity - 1)} className="h-8 w-8 rounded border border-[var(--color-border-default)] disabled:opacity-30">{quantity <= 1 ? <X className="m-auto h-3.5 w-3.5"/> : <Minus className="m-auto h-3.5 w-3.5"/>}</button><b className="w-5 text-center text-sm">{quantity}</b><button type="button" disabled={updateItem.isPending} onClick={() => selectedOrderItem && handleOrderItemExtraQuantityChange(selectedOrderItem.documentId, option, quantity + 1)} className="h-8 w-8 rounded bg-amber-400 text-black disabled:opacity-50"><Plus className="m-auto h-3.5 w-3.5"/></button></div>{picked?.requiresNote && <POSVisualKeyboardField label={translateUi("Required detail")} value={picked.notes ?? ''} onChange={(notes) => selectedOrderItem && handleOrderItemExtraQuantityChange(selectedOrderItem.documentId, picked, quantity, notes)} placeholder={translateUi("Describe {{value0}}", { value0: picked.name })} className="mt-1 w-full"/>}</div>
                  })}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-muted)]">
                  {translateUi("No items found")}</div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                  {filteredItems.map((item) => {
                    const color = item.category
                      ? (catColorMap.get(item.category.documentId) ?? 'bg-zinc-600 active:bg-zinc-500')
                      : 'bg-zinc-600 active:bg-zinc-500'
                    return (
                      <ProductTile
                        key={item.documentId}
                        item={item}
                        color={color}
                        money={money}
                        onTileClick={handleTileClick}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Checkout modal ─────────────────────────────────────────────────── */}
      {checkoutOrderDocumentId && (
        <POSCheckoutModal
          open={showCheckout}
          onClose={() => {
            setShowCheckout(false)
            setCheckoutOrderDocumentId(null)
            setSelectedItemId(null)
            pendingSelectionRef.current = null
            lastAddedSelectionRef.current = null
            setExtrasMode(false)
            setNoteEditorItemId(null)
            if (!activeOrder) onBack()
          }}
          orderDocumentId={checkoutOrderDocumentId}
        />
      )}

      <POSItemOptionsModal
        item={optionsItem}
        money={money}
        saving={addItem.isPending || updateItem.isPending}
        onClose={() => setOptionsItem(null)}
        onConfirm={(variantId, options, weightGrams) => {
          if (optionsItem) {
            void doAddItem(optionsItem, variantId, options, weightGrams)
            setOptionsItem(null)
          }
        }}
      />
      <Modal
        open={!!weightEditorItem}
        onClose={() => setWeightEditorItem(null)}
        title={translateUi("Confirm weight{{value0}}", { value0: weightEditorItem ? ` · ${weightEditorItem.menuItem?.name ?? ''}` : '' })}
        size="sm"
      >
        {weightEditorItem && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">
              {translateUi("Enter the actual scale weight to confirm the final price.")}</p>
            <POSVisualNumpadField
              label={translateUi("Actual weight (grams)")}
              value={weightDraft}
              onChange={setWeightDraft}
              mode="integer"
              placeholder="e.g. 500"
              quickValues={[
                { label: '250 g', value: '250' },
                { label: '500 g', value: '500' },
                { label: '1 kg', value: '1000' },
              ]}
            />
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setWeightEditorItem(null)}>{translateUi("Cancel")}</Button>
              <Button
                size="sm"
                className="flex-1"
                loading={updateItem.isPending}
                disabled={!Number.isInteger(Number(weightDraft)) || Number(weightDraft) < 1}
                onClick={() => updateItem.mutate(
                  { documentId: weightEditorItem.documentId, patch: { weightGrams: Number(weightDraft) } },
                  { onSuccess: () => setWeightEditorItem(null) },
                )}
              >
                {translateUi("Confirm weight")}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
