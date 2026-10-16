function toMoneyNumber(value: unknown): number {
  const numberValue = Number(value ?? 0);
  return Number.isFinite(numberValue) ? Math.round(numberValue * 100) / 100 : 0;
}

function previousPromotionDay(day: number | null) {
  if (!day) return null;
  return day === 1 ? 7 : day - 1;
}

function parsePromotionTimeToMinutes(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value >= 0 && value <= 1440 ? Math.floor(value) : null;
  }
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes !== 0) return null;
  return hours * 60 + minutes;
}

function getPromotionDayAndMinutes(timezoneId: string | null | undefined) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezoneId || 'UTC',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  const dayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const hour = Number(part('hour'));
  const minute = Number(part('minute'));
  return {
    day: dayMap[part('weekday') ?? ''] ?? null,
    minutes: Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null,
  };
}

function promotionRuleMatchesDay(rule: any, currentDay: number | null, currentMinutes: number | null) {
  const days = Array.isArray(rule?.days) ? rule.days.map((value: unknown) => Number(value)) : [];
  if (days.length === 0) return true;
  if (currentDay != null && days.includes(currentDay)) return true;

  const carryOverUntil = parsePromotionTimeToMinutes(rule?.carryOverUntil ?? rule?.afterMidnightUntil);
  if (currentDay == null || currentMinutes == null || carryOverUntil == null) return false;
  if (currentMinutes >= carryOverUntil) return false;

  const previousDay = previousPromotionDay(currentDay);
  return previousDay != null && days.includes(previousDay);
}

function activePromotionForMenuItem(item: any, restaurant: any) {
  const rules = Array.isArray(item?.promotionRules) ? item.promotionRules : [];
  if (rules.length === 0) return null;

  const promotionMoment = getPromotionDayAndMinutes(restaurant?.timezoneId);
  const now = Date.now();
  for (const rule of rules) {
    if (!promotionRuleMatchesDay(rule, promotionMoment.day, promotionMoment.minutes)) continue;

    const startsAt = rule?.startsAt ? new Date(rule.startsAt).getTime() : null;
    const endsAt = rule?.endsAt ? new Date(rule.endsAt).getTime() : null;
    if (startsAt && Number.isFinite(startsAt) && now < startsAt) continue;
    if (endsAt && Number.isFinite(endsAt) && now > endsAt) continue;

    const price = toMoneyNumber(rule?.price);
    if (price <= 0) continue;
    return { price };
  }

  return null;
}

export function effectiveMenuItemBasePrice(item: any, restaurant: any): number {
  return activePromotionForMenuItem(item, restaurant)?.price ?? toMoneyNumber(item?.basePrice);
}
