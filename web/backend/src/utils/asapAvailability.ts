export type AsapAvailabilityMode = 'schedule' | 'manual_on' | 'manual_off';

type OpeningHourSchedule = 'booking' | 'order' | 'delivery';

type AvailabilityResult = {
  acceptAsapOrders: boolean;
  asapAvailabilityMode: AsapAvailabilityMode;
  asapManualUntil: string | null;
  asapScheduleOpen: boolean;
  asapManualExpiredToday: boolean;
};

function normalizeOpeningHourMode(mode: string | null | undefined): OpeningHourSchedule | null {
  if (mode === 'restaurant') return 'booking';
  if (mode === 'takeaway') return 'order';
  if (mode === 'booking' || mode === 'order' || mode === 'delivery') return mode;
  return null;
}

function normalizeAsapMode(mode: unknown): AsapAvailabilityMode {
  return mode === 'manual_on' || mode === 'manual_off' || mode === 'schedule'
    ? mode
    : 'schedule';
}

function zonedParts(date: Date, timezoneId: string | null | undefined) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezoneId || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = part('weekday');
  const dayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const hour = part('hour') === '24' ? '00' : part('hour').padStart(2, '0');
  const minute = part('minute').padStart(2, '0');

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    day: dayMap[weekday] ?? 1,
    timeHHMM: Number(hour) * 100 + Number(minute),
  };
}

function previousDay(day: number) {
  return day === 1 ? 7 : day - 1;
}

export function isAsapScheduleOpenNow(
  openingHours: any[] | null | undefined,
  timezoneId: string | null | undefined,
  schedule: OpeningHourSchedule = 'order',
  now = new Date(),
) {
  const local = zonedParts(now, timezoneId);
  const hours = (openingHours ?? []).filter(
    (oh) => !oh?.special && normalizeOpeningHourMode(oh?.mode) === schedule,
  );

  return hours.some((oh) => {
    const open = Number(oh.open);
    const close = Number(oh.close);
    if (!Number.isFinite(open) || !Number.isFinite(close) || open === close) return false;

    if (open < close) {
      return oh.day === local.day && open <= local.timeHHMM && close > local.timeHHMM;
    }

    return (
      (oh.day === local.day && local.timeHHMM >= open) ||
      (oh.day === previousDay(local.day) && local.timeHHMM < close)
    );
  });
}

export function getEffectiveAsapAvailability(
  restaurant: any,
  openingHours: any[] | null | undefined,
  now = new Date(),
  schedule: OpeningHourSchedule = 'order',
): AvailabilityResult {
  const timezoneId = restaurant?.timezoneId ?? 'UTC';
  const mode = normalizeAsapMode(restaurant?.asapAvailabilityMode);
  const asapManualUntil = typeof restaurant?.asapManualUntil === 'string'
    ? restaurant.asapManualUntil
    : null;
  const scheduleOpen = isAsapScheduleOpenNow(openingHours, timezoneId, schedule, now);

  if (mode === 'manual_off') {
    return {
      acceptAsapOrders: false,
      asapAvailabilityMode: mode,
      asapManualUntil: null,
      asapScheduleOpen: scheduleOpen,
      asapManualExpiredToday: false,
    };
  }

  if (mode === 'manual_on') {
    if (!asapManualUntil) {
      return {
        acceptAsapOrders: true,
        asapAvailabilityMode: mode,
        asapManualUntil: null,
        asapScheduleOpen: scheduleOpen,
        asapManualExpiredToday: false,
      };
    }

    const expiresAt = new Date(asapManualUntil);
    if (Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() > now.getTime()) {
      return {
        acceptAsapOrders: true,
        asapAvailabilityMode: mode,
        asapManualUntil,
        asapScheduleOpen: scheduleOpen,
        asapManualExpiredToday: false,
      };
    }

    const expiredToday = Number.isFinite(expiresAt.getTime()) && zonedParts(expiresAt, timezoneId).date === zonedParts(now, timezoneId).date;
    return {
      acceptAsapOrders: expiredToday ? false : scheduleOpen,
      asapAvailabilityMode: 'schedule',
      asapManualUntil: null,
      asapScheduleOpen: scheduleOpen,
      asapManualExpiredToday: expiredToday,
    };
  }

  return {
    acceptAsapOrders: scheduleOpen,
    asapAvailabilityMode: mode,
    asapManualUntil: null,
    asapScheduleOpen: scheduleOpen,
    asapManualExpiredToday: false,
  };
}
