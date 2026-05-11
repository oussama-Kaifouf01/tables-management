import { PLAN_LIMITS, getMonthlyBookingCounts, type Plan } from '../../../utils/planLimits';
type OpeningHourSchedule = 'booking' | 'order' | 'delivery';

function getFrontendUrl() {
  return (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
}

function getPublicOrderStatusUrl(slug: string | null | undefined, documentId: string | null | undefined) {
  if (!slug || !documentId) return null;
  const frontendUrl = getFrontendUrl();
  const path = `/${slug}/orders/${documentId}`;
  return frontendUrl ? `${frontendUrl}${path}` : path;
}

function summarizePreOrderItems(items: any[] | null | undefined) {
  return (items ?? []).map((item) => {
    const basePrice = Number(item.menuItem?.basePrice ?? 0);
    const quantity = Number(item.quantity ?? 1);
    return {
      documentId: item.documentId,
      menuItemDocumentId: item.menuItem?.documentId ?? null,
      name: item.menuItem?.name ?? 'Item',
      quantity,
      price: basePrice,
      total: basePrice * quantity,
    };
  });
}

function orderStatusPayload(order: any) {
  const items = summarizePreOrderItems(order.preOrderItems);
  const total = items.reduce((sum, item) => sum + item.total, 0);
  return {
    documentId: order.documentId,
    bookosId: order.bookosId ?? order.documentId,
    status: order.status,
    date: order.date,
    time: order.time,
    fulfillmentMethod: order.fulfillmentMethod ?? order.metadata?.fulfillmentMethod ?? 'pickup',
    asap: order.asap ?? order.metadata?.asap === true,
    estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
    estimatedReadyAt:
      order.estimatedReadyMinutes != null && order.updatedAt
        ? new Date(
            new Date(order.updatedAt).getTime() + order.estimatedReadyMinutes * 60_000,
          ).toISOString()
        : null,
    restaurantName: order.restaurant?.name ?? null,
    restaurantSlug: order.restaurant?.slug ?? null,
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    total,
    statusUrl: getPublicOrderStatusUrl(order.restaurant?.slug, order.documentId),
  };
}

function normalizeOpeningHourMode(mode: string | null | undefined): OpeningHourSchedule | null {
  if (mode === 'restaurant') return 'booking';
  if (mode === 'takeaway') return 'order';
  if (mode === 'booking' || mode === 'order' || mode === 'delivery') return mode;
  return null;
}

function getScheduleForRequest(
  bookingKind: 'reservation' | 'order',
  fulfillmentMethod?: 'pickup' | 'delivery',
): OpeningHourSchedule {
  if (bookingKind === 'order') {
    return fulfillmentMethod === 'delivery' ? 'delivery' : 'order';
  }
  return 'booking';
}

export default {
  async getPublicStatus(ctx: any) {
    const strapiInstance = strapi as any;
    const { documentId } = ctx.params as { documentId?: string };

    if (!documentId) {
      return ctx.badRequest('Missing booking documentId.');
    }

    const order = await strapiInstance.documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'bookosId',
        'status',
        'date',
        'time',
        'fulfillmentMethod',
        'asap',
        'estimatedReadyMinutes',
        'updatedAt',
      ],
      populate: {
        restaurant: { fields: ['name', 'slug'] },
        preOrderItems: { populate: { menuItem: { fields: ['documentId', 'name', 'basePrice'] } } },
      },
    });

    if (order) {
      ctx.body = { data: orderStatusPayload(order) };
      return;
    }

    // Backward compatibility for collection orders created before customer-orders existed.
    const legacyBooking = await strapiInstance.documents('api::booking.booking').findOne({
      documentId,
      fields: [
        'documentId',
        'bookosId',
        'status',
        'source',
        'date',
        'time',
        'estimatedReadyMinutes',
        'updatedAt',
        'metadata',
      ],
      populate: {
        restaurant: { fields: ['name', 'slug'] },
        preOrderItems: { populate: { menuItem: { fields: ['documentId', 'name', 'basePrice'] } } },
      },
    });

    const metadata = legacyBooking?.metadata ?? {};
    const isLegacyOrder =
      metadata?.bookingKind === 'order' ||
      legacyBooking?.source === 'collection';

    if (!legacyBooking || !isLegacyOrder) {
      return ctx.notFound('Order not found.');
    }

    ctx.body = { data: orderStatusPayload(legacyBooking) };
  },

  async checkAvailability(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug, date, people, time: timeFilter } = ctx.query as {
      slug?: string;
      date?: string;
      people?: string;
      time?: string;
    };

    if (!slug || !date) {
      return ctx.badRequest('Missing required query params: slug, date.');
    }

    const peopleCount = people ? parseInt(people as string, 10) : 0;

    // Resolve restaurant by slug
    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { slug: { $eq: slug } },
        fields: ['documentId', 'name', 'slug'],
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    // Fetch opening hours for this restaurant
    const openingHours = await strapiInstance
      .documents('api::opening-hour.opening-hour')
      .findMany({
        filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      });

    const bookingHours = (openingHours as any[]).filter(
      (oh) => normalizeOpeningHourMode(oh.mode) === 'booking',
    );

    // Parse YYYY-MM-DD in UTC to avoid timezone-based day-of-week errors
    const [yr, mo, dy] = (date as string).split('-').map(Number);
    if (!yr || !mo || !dy) return ctx.badRequest('Invalid date format. Expected YYYY-MM-DD.');
    const utcDate = new Date(Date.UTC(yr, mo - 1, dy));
    const jsDay = utcDate.getUTCDay();
    const storedDay = jsDay === 0 ? 7 : jsDay;

    // Filter to non-special opening hours matching the day
    const dayOHs = bookingHours.filter(
      (oh) => !oh.special && oh.day === storedDay,
    );

    if (dayOHs.length === 0) {
      ctx.body = { data: { open: false, date, slots: [] } };
      return;
    }

    // Build slotToOH map — tracks which opening hour governs each slot
    // (needed to compute the correct duration per party size later)
    const slotToOH = new Map<string, any>();
    const allSlots = new Set<string>();

    for (const oh of dayOHs) {
      const interval = oh.seatingInterval > 0 ? oh.seatingInterval : 30;
      const duration = oh.seatingDuration > 0 ? oh.seatingDuration : 90;

      const openMins  = Math.floor(oh.open / 100) * 60 + (oh.open % 100);
      const closeMins = Math.floor(oh.close / 100) * 60 + (oh.close % 100);
      const latestStart = closeMins - duration;

      for (let mins = openMins; mins <= latestStart; mins += interval) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        const s = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        allSlots.add(s);
        if (!slotToOH.has(s)) slotToOH.set(s, oh); // first OH wins on overlap
      }
    }

    const slots = Array.from(allSlots).sort();

    // ── Table-aware availability (only when people count is provided) ──────────

    if (peopleCount <= 0) {
      // Backward-compatible response when people is absent
      ctx.body = { data: { open: true, date, restaurantName: restaurant.name, slots } };
      return;
    }

    // Fetch all bookable, non-deleted tables for this restaurant (with area)
    const allTables = await strapiInstance.documents('api::table.table').findMany({
      filters: {
        area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        bookable: { $eq: true },
        bookableOnline: { $eq: true },
        deleted: { $eq: false },
      },
      populate: { area: true },
    });

    // Fetch all pre-defined bookable combinations (with member tables)
    const allCombinations = await strapiInstance.documents('api::table-combination.table-combination').findMany({
      filters: {
        area: { restaurant: { documentId: { $eq: restaurant.documentId } } },
        bookable: { $eq: true },
        bookableOnline: { $eq: true },
      },
      populate: { tables: true },
    });

    // Fetch all active bookings on this date with their table assignments
    const dayBookings = await strapiInstance.documents('api::booking.booking').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        date: { $eq: date },
        status: { $notIn: ['canceled', 'no_show'] },
      },
      populate: { bookingTables: { populate: { table: { fields: ['documentId'] } } } },
      fields: ['time', 'duration'],
    });

    // ── Helper functions ───────────────────────────────────────────────────────

    const toMins = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };

    // Dynamic duration — same logic as createPublic (respects useDurationByPeople)
    function getDurationForParty(oh: any, ppl: number): number {
      if (oh.useDurationByPeople && Array.isArray(oh.durationByPeople) && oh.durationByPeople.length > 0) {
        const sorted = [...oh.durationByPeople].sort((a: any, b: any) => b.people - a.people);
        const rule = sorted.find((r: any) => ppl >= r.people);
        if (rule) return rule.duration;
      }
      return oh.seatingDuration > 0 ? oh.seatingDuration : 90;
    }

    // Set of table documentIds occupied during [slotStart, slotStart+duration)
    function getBookedDocIds(slotTime: string, duration: number): Set<string> {
      const slotStart = toMins(slotTime);
      const slotEnd   = slotStart + duration;
      const booked    = new Set<string>();
      for (const booking of dayBookings as any[]) {
        if (!booking.time) continue;
        const bStart = toMins(booking.time);
        const bEnd   = bStart + (booking.duration ?? 90);
        if (bStart < slotEnd && bEnd > slotStart) {
          for (const bt of booking.bookingTables ?? []) {
            if (bt.table?.documentId) booked.add(bt.table.documentId);
          }
        }
      }
      return booked;
    }

    // Select the best available seating for the party (3-priority algorithm)
    function selectSeating(
      ppl: number,
      booked: Set<string>,
      freeTables: any[],
      combos: any[],
    ): { tableDocumentIds: string; description: string } | null {

      // freeTableIds: tables that are non-booked + non-deleted + bookable (all guaranteed by freeTables)
      const freeTableIds = new Set(freeTables.map((t) => t.documentId));

      // Priority 1: single table that fits (smallest adequate table first)
      const singles = freeTables
        .filter((t) => (t.seatsMin ?? 0) <= ppl && (t.seatsMax ?? 0) >= ppl)
        .sort((a, b) =>
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5) ||
          (a.seatsMax ?? 0) - (b.seatsMax ?? 0),
        );

      if (singles.length > 0) {
        const best = singles[0];
        return {
          tableDocumentIds: best.documentId,
          description: `${best.name} (seats ${best.seatsMin ?? '?'}–${best.seatsMax ?? '?'})`,
        };
      }

      // Priority 2: pre-defined combo — all member tables free+non-deleted, seats fit party
      const viableCombos = combos
        .filter((c) =>
          (c.seatsMin ?? 0) <= ppl &&
          (c.seatsMax ?? 0) >= ppl &&
          (c.tables ?? []).every((t: any) => freeTableIds.has(t.documentId)),
        )
        .sort((a, b) =>
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5) ||
          (a.seatsMax ?? 0) - (b.seatsMax ?? 0),
        );

      if (viableCombos.length > 0) {
        const best  = viableCombos[0];
        const ids   = (best.tables ?? []).map((t: any) => t.documentId).join(',');
        const names = (best.tables ?? []).map((t: any) => t.name).join(' + ');
        return {
          tableDocumentIds: ids,
          description: `${names} (seats ${best.seatsMin}–${best.seatsMax})`,
        };
      }

      // Priority 3: dynamic combo
      // Step 1 — find minimum number of tables needed (greedy descending by seatsMax)
      // Step 2 — among all combos of that size, pick the one with least total seats (minimise waste)
      // e.g. for 5 people: 4+2=6 beats 4+4=8 (same 2 tables, less waste)
      const pool = freeTables
        .filter((t) => t.combinable === true)
        .sort((a, b) =>
          (b.seatsMax ?? 0) - (a.seatsMax ?? 0) ||
          (a.bookingPriority ?? 5) - (b.bookingPriority ?? 5),
        );

      // Step 1: minimum k
      let minK = 0;
      let runningTotal = 0;
      for (const t of pool) {
        minK++;
        runningTotal += t.seatsMax ?? 0;
        if (runningTotal >= ppl) break;
      }
      if (runningTotal < ppl) return null; // impossible even with all tables

      // Step 2: enumerate all C(pool, minK) combos, pick best
      let bestCombo: any[] | null = null;
      let bestTotal = Infinity;

      function findBestCombo(start: number, chosen: any[], total: number) {
        if (chosen.length === minK) {
          if (total >= ppl && total < bestTotal) {
            bestCombo = [...chosen];
            bestTotal = total;
          }
          return;
        }
        const remaining = minK - chosen.length;
        for (let i = start; i <= pool.length - remaining; i++) {
          findBestCombo(i + 1, [...chosen, pool[i]], total + (pool[i].seatsMax ?? 0));
        }
      }
      findBestCombo(0, [], 0);

      if (bestCombo) {
        const selected = bestCombo as any[];
        const minSum = selected.reduce((s: number, t: any) => s + (t.seatsMin ?? 0), 0);
        return {
          tableDocumentIds: selected.map((t: any) => t.documentId).join(','),
          description: `${selected.map((t: any) => t.name).join(' + ')} (seats ${minSum}–${bestTotal})`,
        };
      }

      return null; // no seating found for this slot
    }

    // ── Build availableSlots ───────────────────────────────────────────────────

    const availableSlots: { time: string; tableDocumentIds: string; description: string }[] = [];

    for (const slotTime of slots) {
      const oh = slotToOH.get(slotTime);
      if (!oh) continue;

      const duration = getDurationForParty(oh, peopleCount);

      // Skip slot if party duration extends past closing (base duration may differ from party duration)
      const ohCloseMins = Math.floor(oh.close / 100) * 60 + (oh.close % 100);
      if (toMins(slotTime) + duration > ohCloseMins) continue;

      const booked     = getBookedDocIds(slotTime, duration);
      const freeTables = (allTables as any[]).filter((t) => !booked.has(t.documentId));
      const result     = selectSeating(peopleCount, booked, freeTables, allCombinations as any[]);

      if (result) availableSlots.push({ time: slotTime, ...result });
    }

    // When a specific time was requested, surface it as a top-level field
    // so callers don't have to search through availableSlots themselves.
    const requestedSlot = timeFilter
      ? (availableSlots.find((s) => s.time === timeFilter) ?? null)
      : undefined;

    ctx.body = {
      data: {
        open: true,
        date,
        restaurantName: restaurant.name,
        slots,            // all opening-hour slots (unchanged)
        availableSlots,   // all slots with real available seating for the party
        ...(timeFilter !== undefined && {
          requestedTime: timeFilter,
          requestedSlot,  // the exact slot object if available, null if that time is booked/closed
        }),
      },
    };
  },

  async createPublic(ctx: any) {
    const strapiInstance = strapi as any;
    const body = ctx.request.body as Record<string, unknown>;

    const {
      restaurantSlug,
      date,
      time,
      people,
      message,
      customAnswers,
    } = body as {
      restaurantSlug: string;
      date: string;
      time: string;
      people: number;
      message?: string;
      customAnswers?: Record<string, unknown>;
    };

    // Support both nested guest object (web form) and flat fields (ElevenLabs tool call)
    const guestObj = body.guest as { name?: string; phone?: string; email?: string } | undefined;
    const guestName = guestObj?.name ?? (body.guestName as string | undefined);
    const guestPhone = guestObj?.phone ?? (body.guestPhone as string | undefined);
    const guestEmail = guestObj?.email ?? (body.guestEmail as string | undefined);

    const inputSource = (body.source as string) || 'website';
    const acceptedTerms = body.acceptedTerms as boolean | undefined;
    const tableDocumentIds = body.tableDocumentIds as string | undefined;
    const bookingKindInput = body.bookingKind as 'reservation' | 'order' | undefined;
    const fulfillmentMethodInput = body.fulfillmentMethod as 'pickup' | 'collection' | 'delivery' | undefined;
    const deliveryAddress = body.deliveryAddress as string | undefined;
    const deliveryLocation = body.deliveryLocation as string | undefined;
    const asap = body.asap === true;
    const isLegacyCollectionSource = inputSource === 'collection';
    const bookingKind =
      bookingKindInput === 'order' ||
      fulfillmentMethodInput != null ||
      isLegacyCollectionSource
        ? 'order'
        : 'reservation';
    const fulfillmentMethod =
      bookingKind === 'order'
        ? fulfillmentMethodInput === 'delivery'
          ? 'delivery'
          : 'pickup'
        : undefined;
    const source = isLegacyCollectionSource ? 'website' : inputSource;

    // Validate required fields
    if (!acceptedTerms) {
      return ctx.badRequest('You must accept the terms and conditions.');
    }
    if (!restaurantSlug || !date || !time || !people || !guestName) {
      return ctx.badRequest('Missing required fields: restaurantSlug, date, time, people, guest.name.');
    }
    if (!guestPhone) {
      return ctx.badRequest('Phone number is required.');
    }

    // Resolve restaurant by slug
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: restaurantSlug } },
      fields: ['documentId', 'name', 'slug', 'plan', 'acceptAsapOrders'],
      populate: { bookingPageConfig: true },
    });

    const restaurant = restaurants?.[0];
    if (!restaurant) {
      return ctx.notFound('Restaurant not found.');
    }
    // Internal agent sources bypass the bookingPageConfig gate — always authorised
    const internalSources = ['phone', 'she_answers'];
    if (!internalSources.includes(source) && !restaurant.bookingPageConfig?.enabled) {
      return ctx.forbidden('Online booking is not enabled for this restaurant.');
    }
    if (bookingKind === 'order' && !restaurant.bookingPageConfig?.allowCollectionOrders) {
      return ctx.forbidden('Collection orders are not enabled for this restaurant.');
    }
    if (bookingKind === 'order' && asap && !restaurant.acceptAsapOrders) {
      return ctx.badRequest('ASAP orders are not available right now.');
    }
    if (bookingKind === 'order' && fulfillmentMethod === 'delivery' && !deliveryAddress?.trim()) {
      return ctx.badRequest('Delivery address is required.');
    }
    const requestedSchedule = getScheduleForRequest(bookingKind, fulfillmentMethod);

    // Find opening hour for the given date + time (parse in UTC to avoid TZ issues)
    const [bYr, bMo, bDy] = (date as string).split('-').map(Number);
    const utcBookDate = new Date(Date.UTC(bYr, bMo - 1, bDy));
    const jsDay = utcBookDate.getUTCDay();
    const dayOfWeek = jsDay === 0 ? 7 : jsDay;

    const openingHours = await strapiInstance.documents('api::opening-hour.opening-hour').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
    });
    const relevantOpeningHours = (openingHours as any[]).filter(
      (oh) => normalizeOpeningHourMode(oh.mode) === requestedSchedule,
    );

    // Convert "HH:MM" to HHMM integer for comparison
    const [hh, mm] = (time as string).split(':').map(Number);
    const timeHHMM = hh * 100 + mm;

    const matchingOH = relevantOpeningHours.find((oh: any) => {
      return oh.day === dayOfWeek && oh.open <= timeHHMM && oh.close > timeHHMM;
    });

    let isImmediateFallback = false;
    if (bookingKind === 'order' && restaurant.acceptAsapOrders && !asap && !matchingOH) {
      const selectedAt = new Date(`${date}T${time}:00`);
      const now = new Date();
      const diffMs = Math.abs(selectedAt.getTime() - now.getTime());
      isImmediateFallback = date === now.toISOString().slice(0, 10) && diffMs <= 90 * 60 * 1000;
    }

    const isAsapCollectionOrder =
      bookingKind === 'order' &&
      restaurant.acceptAsapOrders &&
      (asap || isImmediateFallback);

    if (!matchingOH && !isAsapCollectionOrder) {
      return ctx.badRequest('Selected date/time is outside restaurant opening hours.');
    }

    // Determine booking duration
    let duration = matchingOH?.seatingDuration || (bookingKind === 'order' ? 30 : 90);
    if (matchingOH?.useDurationByPeople && Array.isArray(matchingOH.durationByPeople)) {
      const rule = matchingOH.durationByPeople
        .sort((a: any, b: any) => b.people - a.people)
        .find((r: any) => people >= r.people);
      if (rule) duration = rule.duration;
    }

    // Build dateTime strings
    const dateTimeStr = `${date}T${time}:00.000Z`;
    const endMs = new Date(dateTimeStr).getTime() + duration * 60 * 1000;
    const endDateTimeStr = new Date(endMs).toISOString();

    // ── Pre-flight table conflict check ──────────────────────────────────────
    // Re-validate that requested tables are still free BEFORE creating the booking.
    // This prevents the race condition where two simultaneous requests grab the same
    // tables — previously the error was swallowed after the booking was already created.
    if (tableDocumentIds && tableDocumentIds.trim().length > 0) {
      const requestedIds = tableDocumentIds.split(',').map((s: string) => s.trim()).filter(Boolean);
      const toMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      const newStart = toMins(time as string);
      const newEnd = newStart + duration;

      const conflictBookings = await strapiInstance.documents('api::booking.booking').findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          date: { $eq: date },
          status: { $notIn: ['canceled', 'no_show'] },
        },
        populate: { bookingTables: { populate: { table: { fields: ['documentId'] } } } },
        fields: ['time', 'duration'],
      });

      const bookedNow = new Set<string>();
      for (const b of conflictBookings as any[]) {
        if (!b.time) continue;
        const bStart = toMins(b.time);
        const bEnd = bStart + (b.duration ?? 90);
        if (bStart < newEnd && bEnd > newStart) {
          for (const bt of b.bookingTables ?? []) {
            if (bt.table?.documentId) bookedNow.add(bt.table.documentId);
          }
        }
      }

      const conflicted = requestedIds.filter((id: string) => bookedNow.has(id));
      if (conflicted.length > 0) {
        return ctx.conflict('The selected tables are no longer available. Please refresh and choose a different time or table.');
      }
    }

    // ── Plan enforcement for customer-page bookings ───────────────────────────
    // Internal sources (phone, she_answers) bypass the customer-page limit.
    if (!internalSources.includes(source)) {
      const plan: Plan = restaurant.plan ?? 'free';
      const limits = PLAN_LIMITS[plan];
      if (limits.monthlyCustomerPageBookings !== Infinity) {
        const { customerPage } = await getMonthlyBookingCounts(strapiInstance, restaurant.documentId);
        if (customerPage >= limits.monthlyCustomerPageBookings) {
          return ctx.tooManyRequests(
            `Monthly online booking limit reached (${limits.monthlyCustomerPageBookings}). Please contact the restaurant directly.`,
          );
        }
      }
    }

    // Build bookosId
    const bookosId = `public-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const metadata = {
      ...(customAnswers ? { customAnswers } : {}),
      bookingKind,
      originChannel: source,
      ...(bookingKind === 'order'
        ? {
            fulfillmentMethod: fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
            asap: isAsapCollectionOrder,
            ...(deliveryAddress?.trim() ? { deliveryAddress: deliveryAddress.trim() } : {}),
            ...(deliveryLocation?.trim() ? { deliveryLocation: deliveryLocation.trim() } : {}),
          }
        : {}),
    };

    if (bookingKind === 'order') {
      const order = await strapiInstance.documents('api::customer-order.customer-order').create({
        data: {
          bookosId,
          restaurant: restaurant.documentId,
          openingHour: matchingOH?.documentId ?? null,
          date,
          time,
          dateTime: dateTimeStr,
          endDateTime: endDateTimeStr,
          people: Number(people) || 1,
          duration,
          status: 'request',
          source,
          fulfillmentMethod: fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
          asap: isAsapCollectionOrder,
          deliveryAddress: deliveryAddress?.trim() || null,
          deliveryLocation: deliveryLocation?.trim() || null,
          comment: message || '',
          guest: {
            name: guestName,
            email: guestEmail || null,
            phone: guestPhone || '',
            notificationSms: false,
            notificationEmail: false,
          },
          metadata,
          sendNotification: true,
          seenByRestaurant: false,
          activityAt: new Date().toISOString(),
        },
      });

      const preOrderItems = (body.preOrderItems as any[]) ?? [];
      for (const item of preOrderItems) {
        if (!item.menuItemDocumentId) continue;
        await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').create({
          data: {
            customerOrder: order.documentId,
            menuItem: item.menuItemDocumentId,
            variant: item.variantDocumentId ?? null,
            quantity: item.quantity ?? 1,
            course: item.course ?? 'main',
            notes: item.notes ?? '',
          },
        });
      }

      ctx.status = 201;
      return {
        data: {
          documentId: order.documentId,
          bookosId: order.bookosId,
          date: order.date,
          time: order.time,
          people: order.people,
          status: order.status,
          entity: 'customer-order',
          statusUrl: getPublicOrderStatusUrl(restaurant.slug, order.documentId),
        },
      };
    }

    // Create booking
    const booking = await strapiInstance.documents('api::booking.booking').create({
      data: {
        bookosId,
        restaurant: restaurant.documentId,
        openingHour: matchingOH?.documentId ?? null,
        date,
        time,
        dateTime: dateTimeStr,
        endDateTime: endDateTimeStr,
        people: Number(people),
        duration,
        status: 'request',
        source,
        comment: message || '',
        guest: {
          name: guestName,
          email: guestEmail || null,
          phone: guestPhone || '',
          notificationSms: false,
          notificationEmail: false,
        },
        metadata,
        sendNotification: true,
        seenByRestaurant: false,
        activityAt: new Date().toISOString(),
      },
    });

    // ── Auto-assign tables from check_availability response ───────────────────
    // tableDocumentIds is a comma-separated string, e.g. "abc123" or "abc123,def456"
    // The booking-table beforeCreate lifecycle is the authoritative conflict guard.
    if (tableDocumentIds && tableDocumentIds.trim().length > 0) {
      const docIds = tableDocumentIds.split(',').map((s) => s.trim()).filter(Boolean);

      for (const tableDocId of docIds) {
        const tableRecord = await strapiInstance.documents('api::table.table').findOne({
          documentId: tableDocId,
          populate: { area: true },
        });

        if (!tableRecord) continue; // table not found — skip silently

        const area = tableRecord.area;

        await strapiInstance.documents('api::booking-table.booking-table').create({
          data: {
            booking: booking.documentId,
            table: tableDocId,
            name: tableRecord.name,
            seatsMin: tableRecord.seatsMin ?? null,
            seatsMax: tableRecord.seatsMax ?? null,
            areaSnapshot: area
              ? {
                  bookosId: area.bookosId ?? '',
                  name: area.name ?? '',
                  internalNote: area.internalNote ?? '',
                  bookingPriority: area.bookingPriority ?? 5,
                }
              : null,
          },
        });
      }
    }

    // ── Pre-order items ───────────────────────────────────────────────────────
    // Accept optional array of pre-ordered menu items submitted with the booking.
    // Shape: [{ menuItemDocumentId, variantDocumentId?, quantity?, course?, notes? }]
    const preOrderItems = (body.preOrderItems as any[]) ?? [];
    for (const item of preOrderItems) {
      if (!item.menuItemDocumentId) continue;
      await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').create({
        data: {
          booking: booking.documentId,
          menuItem: item.menuItemDocumentId,
          variant: item.variantDocumentId ?? null,
          quantity: item.quantity ?? 1,
          course: item.course ?? 'main',
          notes: item.notes ?? '',
        },
      });
    }

    ctx.status = 201;
    return {
      data: {
        documentId: booking.documentId,
        bookosId: booking.bookosId,
        date: booking.date,
        time: booking.time,
        people: booking.people,
        status: booking.status,
      },
    };
  },

  async getPublicMenu(ctx: any) {
    const strapiInstance = strapi as any;
    const { slug } = ctx.query as { slug?: string };

    if (!slug) return ctx.badRequest('Missing required query param: slug.');

    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: slug } },
      fields: ['documentId'],
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const items = await strapiInstance.documents('api::menu-item.menu-item').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        isAvailable: { $eq: true },
        deleted: { $ne: true },
      },
      populate: { category: true },
      pagination: { pageSize: 200 },
      sort: ['sortOrder:asc', 'name:asc'],
    });

    ctx.body = { data: items };
  },
};
