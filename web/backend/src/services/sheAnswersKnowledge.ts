// Day convention matches the rest of the codebase: 1=Monday … 6=Saturday, 7=Sunday
const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

function hhmmToReadable(hhmm: number): string {
  const h = Math.floor(hhmm / 100);
  const m = hhmm % 100;
  const period = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

interface OpeningHourInput {
  day: number;
  open: number;
  close: number;
  special: boolean;
  mode?: string;
  name?: string;
  maxGuests?: number;
  seatingInterval?: number;
  seatingDuration?: number;
  note?: string;
  areas?: Array<{ name: string }>;
}

interface TableInput {
  name: string;
  seatsMin: number;
  seatsMax: number;
  bookable: boolean;
  deleted: boolean;
}

interface AreaInput {
  name: string;
  bookable: boolean;
  bookableOnline: boolean;
  tables?: TableInput[];
}

interface RestaurantInput {
  name: string;
  slug?: string;
  phone?: string;
  email?: string;
  address?: {
    address1?: string;
    city?: string;
    postalCode?: string;
    countryCode?: string;
    country?: string;
  };
  languageCode?: string;
  openingHours?: OpeningHourInput[];
  areas?: AreaInput[];
}

export function generateKnowledgeBaseText(restaurant: RestaurantInput): string {
  const lines: string[] = [];
  const usesDaSandoOrderNumbers = String(restaurant.slug ?? '').trim().toLowerCase() === 'da-sando';

  // ── Restaurant Info ──────────────────────────────────────────
  lines.push('RESTAURANT INFORMATION');
  lines.push('======================');
  lines.push(`Name: ${restaurant.name}`);
  if (restaurant.phone) lines.push(`Phone: ${restaurant.phone}`);
  if (restaurant.email) lines.push(`Email: ${restaurant.email}`);

  const addr = restaurant.address;
  if (addr) {
    const parts = [addr.address1, addr.city, addr.postalCode, addr.country || addr.countryCode].filter(Boolean);
    if (parts.length > 0) lines.push(`Address: ${parts.join(', ')}`);
  }

  if (restaurant.languageCode) lines.push(`Language: ${restaurant.languageCode}`);

  lines.push('');

  // ── Opening Hours ────────────────────────────────────────────
  lines.push('OPENING HOURS');
  lines.push('=============');

  const regularOHs = (restaurant.openingHours || []).filter(
    (oh) => !oh.special && (oh.mode === 'booking' || oh.mode === 'restaurant' || !oh.mode),
  );

  if (regularOHs.length === 0) {
    lines.push('Opening hours not configured.');
  } else {
    // Build a map of day → array of opening hour entries
    const byDay = new Map<number, OpeningHourInput[]>();
    for (const oh of regularOHs) {
      if (!byDay.has(oh.day)) byDay.set(oh.day, []);
      byDay.get(oh.day)!.push(oh);
    }

    // Output in Mon–Sun order
    const allDays = [1, 2, 3, 4, 5, 6, 7];
    const openDays = new Set(regularOHs.map((oh) => oh.day));

    for (const day of allDays) {
      const dayName = DAY_NAMES[day];
      if (!openDays.has(day)) {
        lines.push(`${dayName}: CLOSED`);
        continue;
      }

      const dayOHs = byDay.get(day) || [];
      for (const oh of dayOHs) {
        let line = `${dayName}: ${hhmmToReadable(oh.open)} – ${hhmmToReadable(oh.close)}`;
        if (oh.maxGuests && oh.maxGuests > 0) line += ` (max ${oh.maxGuests} guests)`;
        if (oh.note) line += ` — ${oh.note}`;
        lines.push(line);
      }
    }
  }

  lines.push('');

  // ── Ordering Hours ────────────────────────────────────────────
  lines.push('ORDERING HOURS');
  lines.push('==============');

  const orderOHs = (restaurant.openingHours || []).filter(
    (oh) => !oh.special && (oh.mode === 'order' || oh.mode === 'takeaway' || oh.mode === 'delivery'),
  );

  if (orderOHs.length === 0) {
    lines.push('Ordering hours not configured.');
  } else {
    const byModeAndDay = new Map<string, Map<number, OpeningHourInput[]>>();
    for (const oh of orderOHs) {
      const mode = oh.mode === 'delivery' ? 'Delivery' : 'Pickup/collection';
      if (!byModeAndDay.has(mode)) byModeAndDay.set(mode, new Map());
      const byDay = byModeAndDay.get(mode)!;
      if (!byDay.has(oh.day)) byDay.set(oh.day, []);
      byDay.get(oh.day)!.push(oh);
    }

    for (const [mode, byDay] of byModeAndDay) {
      lines.push(`${mode}:`);
      for (const day of [1, 2, 3, 4, 5, 6, 7]) {
        const dayOHs = byDay.get(day) ?? [];
        if (dayOHs.length === 0) {
          lines.push(`${DAY_NAMES[day]}: CLOSED`);
          continue;
        }
        for (const oh of dayOHs) {
          let line = `${DAY_NAMES[day]}: ${hhmmToReadable(oh.open)} - ${hhmmToReadable(oh.close)}`;
          if (oh.note) line += ` - ${oh.note}`;
          lines.push(line);
        }
      }
    }

    lines.push('Scheduled food orders are valid only during the ordering hours above. Always use check_order_availability before creating a scheduled order.');
  }

  lines.push('');

  // ── Booking Slots ────────────────────────────────────────────
  lines.push('BOOKING SLOTS');
  lines.push('=============');

  const firstOH = (restaurant.openingHours || []).find((oh) => !oh.special);
  const interval = firstOH?.seatingInterval && firstOH.seatingInterval > 0 ? firstOH.seatingInterval : 30;
  const duration = firstOH?.seatingDuration && firstOH.seatingDuration > 0 ? firstOH.seatingDuration : 90;

  lines.push(`Reservations are accepted every ${interval} minutes.`);
  lines.push(`Standard reservation duration: ${duration} minutes.`);

  lines.push('');

  // ── Dining Areas ─────────────────────────────────────────────
  lines.push('DINING AREAS');
  lines.push('============');

  const areas = (restaurant.areas || []).filter((a) => a.bookable);
  if (areas.length === 0) {
    lines.push('No bookable dining areas configured.');
  } else {
    for (const area of areas) {
      const onlineLabel = area.bookableOnline ? '(bookable online)' : '(staff only)';
      lines.push(`Area: ${area.name} ${onlineLabel}`);

      const activeTables = (area.tables || []).filter((t) => !t.deleted && t.bookable);
      if (activeTables.length > 0) {
        for (const table of activeTables) {
          const seats = table.seatsMin === table.seatsMax
            ? `${table.seatsMin} seats`
            : `${table.seatsMin}–${table.seatsMax} seats`;
          lines.push(`  - ${table.name}: ${seats}`);
        }
      }
    }
  }

  lines.push('');

  // ── Booking Rules ─────────────────────────────────────────────
  lines.push('BOOKING RULES');
  lines.push('=============');
  lines.push('- Always use the check_availability tool before confirming a time slot.');
  lines.push('- Always use the create_booking tool to complete a reservation.');
  lines.push(usesDaSandoOrderNumbers
    ? '- For Da-sando phone orders, do not ask for a customer name. Use the caller phone number and delivery address when needed; the backend assigns an order number.'
    : '- Required from the guest: full name and phone number.');
  lines.push('- Ask for the number of guests and their preferred date and time.');
  lines.push('- If the preferred slot is unavailable, suggest the nearest available slot.');
  lines.push('- Confirm all details with the guest before creating the booking.');
  lines.push('- Bookings are placed in "request" status — the restaurant will review and confirm.');

  return lines.join('\n');
}
