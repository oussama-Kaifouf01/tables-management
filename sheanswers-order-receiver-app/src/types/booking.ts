// Mirrors frontend/src/lib/types/booking.ts (subset used by the receiver app)

export type BookingStatus =
  | 'request'
  | 'approved'
  | 'arrived'
  | 'in_delivery'
  | 'seated'
  | 'left'
  | 'no_show'
  | 'canceled'
  | 'waitlist';

export type BookingSource =
  | 'api'
  | 'email'
  | 'facebook'
  | 'google'
  | 'import'
  | 'instagram'
  | 'message'
  | 'other'
  | 'phone'
  | 'walkin'
  | 'website'
  | 'she_answers'
  | 'collection';
// `collection` is legacy-only. New order records keep the real channel in `source`
// and use metadata to distinguish reservations from orders.

export interface Guest {
  name?: string;
  email?: string;
  phone?: string;
  notificationSms?: boolean;
  notificationEmail?: boolean;
}

export interface MenuItemRef {
  documentId: string;
  name: string;
  basePrice?: number;
}

export interface SelectedOrderOption {
  name: string;
  quantity?: number;
  group?: string;
  priceDelta?: number;
  menuItemDocumentId?: string;
  notes?: string;
}

export interface PreOrderItem {
  id?: number;
  documentId?: string;
  quantity: number;
  course: 'starter' | 'main' | 'dessert' | 'drink' | 'side';
  notes?: string;
  selectedOptions?: SelectedOrderOption[];
  menuItem?: MenuItemRef;
}

export interface BookingTableRef {
  id?: number;
  documentId?: string;
  name: string;
  seatsMin?: number;
  seatsMax?: number;
}

export interface Booking {
  id: number;
  documentId: string;
  bookosId?: string;
  date: string;
  time: string;
  dateTime?: string;
  endDateTime?: string;
  people: number;
  duration: number;
  status: BookingStatus;
  source: BookingSource;
  fulfillmentMethod?: 'pickup' | 'delivery';
  asap?: boolean;
  deliveryAddress?: string | null;
  deliveryLocation?: string | null;
  deliveryLatitude?: number | string | null;
  deliveryLongitude?: number | string | null;
  deliveryDistanceKm?: number | string | null;
  deliveryFee?: number | string | null;
  deliveryChargePerKm?: number | string | null;
  comment?: string;
  note?: string;
  metadata?: Record<string, unknown>;
  seenByRestaurant?: boolean;
  estimatedReadyMinutes?: number | null;
  guest?: Guest;
  bookingTables?: BookingTableRef[];
  preOrderItems?: PreOrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: number;
  username: string;
  email: string;
}

export interface RestaurantSummary {
  id: number;
  documentId: string;
  name: string;
  slug?: string;
  currency?: string;
  timezoneId?: string;
  onboardingCompleted?: boolean;
  acceptAsapOrders?: boolean;
  asapAvailabilityMode?: 'schedule' | 'manual_on' | 'manual_off';
  asapManualUntil?: string | null;
  asapScheduleOpen?: boolean;
  asapManualExpiredToday?: boolean;
  ticketLogo?: {
    id: number;
    url: string;
    width?: number;
    height?: number;
    formats?: {
      thumbnail?: { url: string; width: number; height: number };
      small?: { url: string; width: number; height: number };
      medium?: { url: string; width: number; height: number };
      large?: { url: string; width: number; height: number };
    };
  } | null;
  bookingPageConfig?: {
    documentId: string;
    allowScheduledCollectionOrders?: boolean;
    scheduledOrderLeadMinutes?: number;
  } | null;
}
