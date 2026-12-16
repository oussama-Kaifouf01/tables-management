export type POSOrderStatus = 'open' | 'sent' | 'partially_paid' | 'paid' | 'voided' | 'closed'
export type POSItemStatus = 'pending' | 'sent' | 'in_progress' | 'ready' | 'served' | 'voided'
export type POSServiceMode = 'table' | 'counter' | 'takeaway'
export type TenderType = 'cash' | 'card' | 'digital_wallet' | 'loyalty_points' | 'voucher'
export type TaxClass = 'standard' | 'reduced' | 'zero'
export type PrepStation = 'kitchen' | 'bar' | 'grill' | 'cold' | 'none'
export type ItemCourse = 'starter' | 'main' | 'dessert' | 'drink' | 'side'

export interface MenuItemPromotionRule {
  days?: number[]
  price?: number | string
  startsAt?: string | null
  endsAt?: string | null
  carryOverUntil?: string | number | null
  label?: string | null
}

export interface ActiveMenuItemPromotion {
  price: number
  regularPrice: number
  label?: string | null
}

export interface MenuCategory {
  id: number
  documentId: string
  bookosId: string
  name: string
  description: string
  imageUrl?: string | null
  sortOrder: number
}

export interface MenuItemVariant {
  id: number
  documentId: string
  bookosId: string
  name: string
  priceDelta: number
  isAvailable: boolean
}

export interface MenuModifier {
  id: number
  documentId: string
  bookosId: string
  name: string
  priceDelta: number
  isAvailable?: boolean
  menuItemDocumentId?: string
}

export interface DietaryTag {
  id: number
  documentId: string
  bookosId: string
  name: string
  icon: string
  color: string
  sortOrder: number
}

export interface MenuItem {
  id: number
  documentId: string
  bookosId: string
  name: string
  description: string
  basePrice: number
  soldByWeight?: boolean
  minimumWeightGrams?: number | null
  estimatedWeightGramsPerPiece?: number | null
  regularBasePrice?: number
  promotionRules?: MenuItemPromotionRule[] | null
  activePromotion?: ActiveMenuItemPromotion | null
  taxClass: TaxClass
  isAvailable: boolean
  stockTracking: boolean
  stockCount: number | null
  prepStation: PrepStation
  imageUrl: string | null
  sortOrder: number
  deleted?: boolean
  orderRole?: 'standalone' | 'child_only'
  extraAppliesToCategories?: string[] | null
  extraAppliesToItems?: string[] | null
  category: MenuCategory | null
  restaurant?: { timezoneId?: string | null } | null
  variants: MenuItemVariant[]
  modifiers: MenuModifier[]
  dietaryTags: DietaryTag[]
}

export interface POSOrderItem {
  id: number
  documentId: string
  clientRequestId?: string | null
  syncRevision?: number
  quantity: number
  weightGrams?: number | null
  weightIsEstimate?: boolean
  unitPrice: number
  taxRate: number
  modifiers: Record<string, unknown> | unknown[] | null
  course: ItemCourse
  seatNumber: number | null
  notes: string
  status: POSItemStatus
  sentToKitchenAt: string | null
  servedAt: string | null
  menuItem: MenuItem
  variant: MenuItemVariant | null
}

export interface POSPayment {
  id: number
  documentId: string
  bookosId: string
  amount: number
  tenderType: TenderType
  gatewayRef: string | null
  status: 'pending' | 'completed' | 'failed' | 'refunded'
  tipAmount: number
  processedAt: string
  terminalId?: string | null
  clientRequestId?: string | null
  syncRevision?: number
}

export interface POSOrder {
  id: number
  documentId: string
  clientRequestId?: string | null
  syncRevision?: number
  bookosId: string
  status: POSOrderStatus
  covers: number | null
  notes: string
  openedAt: string
  closedAt: string | null
  orderNumber?: number | null
  orderNumberDate?: string | null
  orderLabel?: string | null
  splitGroupId?: string | null
  splitParentDocumentId?: string | null
  splitPartNumber?: number | null
  splitPartCount?: number | null
  daySessionId?: string | null
  terminalId?: string | null
  terminalName?: string | null
  staffId?: string | null
  staffName?: string | null
  slotKey?: string | null
  slotStartAt?: string | null
  slotEndAt?: string | null
  slotLabel?: string | null
  kitchenPrintedAt?: string | null
  kitchenPrintConfirmedAt?: string | null
  kitchenPrintProtocolVersion?: number | null
  kitchenTicketSnapshot?: Record<string, unknown> | null
  serviceMode?: POSServiceMode
  table: { id: number; documentId: string; name: string; seatsMax: number } | null
  booking: {
    documentId: string
    bookingTables?: { table: { documentId: string; name: string } | null }[]
  } | null
  orderItems: POSOrderItem[]
  payments: POSPayment[]
  /** Server item IDs removed while this order is an unsent local draft. */
  localDeletedItemIds?: string[]
  /** Prevent background reads from replacing locally edited draft state. */
  localDraftDirty?: boolean
  /** Local-only: Dexie index field — mirrors table.documentId */
  tableDocId?: string
}

export interface POSCheckoutTotals {
  subtotal: number
  taxTotal: number
  tipTotal: number
  totalPaid: number
  balance: number
  currency: string
}

export interface POSOrderTimelineEvent {
  id: number
  documentId: string
  action: string
  entityType?: string | null
  entityId?: string | null
  beforeState?: Record<string, unknown> | null
  afterState?: Record<string, unknown> | null
  occurredAt: string
  cameraTimestamp?: string | null
  cameraReplayUrl?: string | null
}

export interface EndOfDayReport {
  date: string
  totalOrders: number
  grossRevenue: number
  netRevenue: number
  byTenderType: Record<string, number>
  voidedOrders: number
  voidedValue: number
  topItems: { menuItemId: string; name: string; categoryId: string; categoryName: string; qty: number; revenue: number }[]
  topCategories: { categoryId: string; name: string; qty: number; revenue: number }[]
}

export interface POSExpense { documentId: string; description: string; category?: string | null; amount: number; paidFrom: 'cash' | 'card' | 'other'; occurredAt: string; createdAt?: string; terminalId?: string | null; terminalName?: string | null }
export interface POSCashDrawer { session: null | { documentId: string; terminalId?: string | null; terminalName?: string | null; openingFloat: number; openedAt: string }; openingCash: number; cashSales: number; cardSales: number; cashExpenses: number; expectedCash: number }

export interface BookingPreOrderItem {
  id: number
  documentId: string
  quantity: number
  weightGrams?: number | null
  weightIsEstimate?: boolean
  course: ItemCourse
  notes: string
  selectedOptions?: unknown[]
  menuItem: MenuItem
  variant: MenuItemVariant | null
  /** Local-only field used as Dexie index — populated from the booking relation */
  bookingDocumentId?: string
  /** Local-only field used as Dexie index - populated from the customerOrder relation */
  orderDocumentId?: string
  customerOrder?: { documentId: string } | null
}

export interface ItemSalesRow {
  menuItemId: string
  menuItemName: string
  quantitySold: number
  totalRevenue: number
}
