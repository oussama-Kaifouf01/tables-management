import type {
  MenuItem,
  MenuItemVariant,
  MenuModifier,
  DietaryTag,
  PrepStation,
  TaxClass,
} from '@/lib/types/pos'

const PREP_STATIONS: PrepStation[] = ['kitchen', 'bar', 'grill', 'cold', 'none']
const TAX_CLASSES: TaxClass[] = ['standard', 'reduced', 'zero']

function isPrepStation(value: unknown): value is PrepStation {
  return typeof value === 'string' && PREP_STATIONS.includes(value as PrepStation)
}

function isTaxClass(value: unknown): value is TaxClass {
  return typeof value === 'string' && TAX_CLASSES.includes(value as TaxClass)
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : []
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((entry) => String(entry ?? '').trim()).filter(Boolean)
    : []
}

export function normalizeMenuItemVariant(value: unknown): MenuItemVariant {
  const variant = (value ?? {}) as Partial<MenuItemVariant>
  return {
    id: variant.id ?? 0,
    documentId: variant.documentId ?? '',
    bookosId: variant.bookosId ?? '',
    name: variant.name ?? '',
    priceDelta: Number(variant.priceDelta ?? 0),
    isAvailable: variant.isAvailable ?? true,
  }
}

export function normalizeMenuModifier(value: unknown): MenuModifier {
  const modifier = (value ?? {}) as Partial<MenuModifier>
  return {
    id: modifier.id ?? 0,
    documentId: modifier.documentId ?? '',
    bookosId: modifier.bookosId ?? '',
    name: modifier.name ?? '',
    priceDelta: Number(modifier.priceDelta ?? 0),
  }
}

export function normalizeDietaryTag(value: unknown): DietaryTag {
  const tag = (value ?? {}) as Partial<DietaryTag>
  return {
    id: tag.id ?? 0,
    documentId: tag.documentId ?? '',
    bookosId: tag.bookosId ?? '',
    name: tag.name ?? '',
    icon: tag.icon ?? 'AlertTriangle',
    color: tag.color ?? '#B7791F',
    sortOrder: Number(tag.sortOrder ?? 0),
  }
}

export function normalizeMenuItem(value: unknown): MenuItem {
  const item = (value ?? {}) as Partial<MenuItem>
  return {
    id: item.id ?? 0,
    documentId: item.documentId ?? '',
    bookosId: item.bookosId ?? '',
    name: item.name ?? '',
    description: item.description ?? '',
    basePrice: Number(item.basePrice ?? 0),
    taxClass: isTaxClass(item.taxClass) ? item.taxClass : 'standard',
    isAvailable: item.isAvailable ?? true,
    stockTracking: item.stockTracking ?? false,
    stockCount: item.stockCount ?? null,
    prepStation: isPrepStation(item.prepStation) ? item.prepStation : 'none',
    imageUrl: item.imageUrl ?? null,
    sortOrder: Number(item.sortOrder ?? 0),
    orderRole: item.orderRole === 'child_only' ? 'child_only' : 'standalone',
    extraAppliesToCategories: asStringArray(item.extraAppliesToCategories),
    extraAppliesToItems: asStringArray(item.extraAppliesToItems),
    category: item.category ?? null,
    variants: asArray<MenuItemVariant>(item.variants).map(normalizeMenuItemVariant),
    modifiers: asArray<MenuModifier>(item.modifiers).map(normalizeMenuModifier),
    dietaryTags: asArray<DietaryTag>(item.dietaryTags).map(normalizeDietaryTag),
  }
}

export function normalizeMenuItems(values: unknown): MenuItem[] {
  return asArray<MenuItem>(values).map(normalizeMenuItem)
}
