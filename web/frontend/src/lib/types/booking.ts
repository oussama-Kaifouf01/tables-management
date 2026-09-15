export type BookingStatus =
  | 'request' | 'approved' | 'arrived'
  | 'in_delivery' | 'seated' | 'left' | 'no_show'
  | 'canceled' | 'waitlist'

export type BookingSource =
  | 'api' | 'email' | 'facebook' | 'google' | 'import'
  | 'instagram' | 'message' | 'other' | 'phone' | 'walkin' | 'website' | 'she_answers' | 'admin_app' | 'collection'
// `collection` is legacy-only. New order records keep the real channel in `source`
// (`website`, `phone`, `she_answers`, etc.) and use metadata to mark order semantics.

export interface Guest {
  name: string
  email?: string
  phone?: string
  notificationSms: boolean
  notificationEmail: boolean
}

export interface Booking {
  id: number
  documentId: string
  bookosId: string
  date: string
  time: string
  dateTime: string
  endDateTime: string
  people: number
  duration: number
  status: BookingStatus
  source: BookingSource
  languageCode: string
  comment?: string
  note?: string
  noteAuthor?: string
  referrer?: string
  metadata?: Record<string, unknown>
  sendNotification: boolean
  seenByRestaurant: boolean
  internalId?: string
  activityAt: string
  guest: Guest
  bookingTables?: BookingTable[]
  bookingCustomFields?: BookingCustomField[]
  openingHour?: { id: number; bookosId: string; name?: string }
  restaurant?: { id: number; name: string }
  comments?: BookingComment[]
  guestFeedback?: GuestFeedback | null
  createdAt: string
  updatedAt: string
}

export interface BookingTable {
  id: number
  documentId: string
  name: string
  seatsMin: number
  seatsMax: number
  table?: { id: number; documentId: string; name: string }
  areaSnapshot?: {
    bookosId: string
    name: string
    internalNote?: string
    bookingPriority: number
  }
}

export interface BookingCustomField {
  id: number
  name: string
  label: string
  value: unknown
  multipleChoiceValueName?: string
  customField?: { id: number; bookosId: string }
}

export interface BookingComment {
  id: number
  bookosId: string
  text: string
  role: 'restaurant' | 'guest'
  sendNotification: boolean
  createdAt: string
}

export interface GuestFeedback {
  id: number
  bookosId: string
  type: string
  recommended: boolean
  atmosphere: number
  food: number
  service: number
  value: number
  message?: string
  submitted: boolean
  createdAt: string
}

export interface GuestProfile {
  key: string           // "phone:{digits}" | "email:{addr}" | "name:{name}"
  name: string          // most recent name used
  phone: string
  email: string
  bookings: Booking[]   // all bookings, sorted newest → oldest
  visitCount: number
  totalPeople: number   // sum of booking.people
}

export interface BookingFilters {
  date?: string
  dateFrom?: string
  dateTo?: string
  status?: BookingStatus[]
  bookingKind?: 'reservation' | 'order'
  source?: BookingSource
  excludeSource?: BookingSource
  search?: string
  page?: number
  pageSize?: number
}
