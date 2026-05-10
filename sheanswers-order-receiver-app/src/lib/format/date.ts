import { format, parseISO, isToday, isTomorrow } from 'date-fns';
import i18n from '../i18n';

export function formatDate(input: string | Date): string {
  const d = typeof input === 'string' ? parseISO(input) : input;
  if (isToday(d)) return i18n.t('date.today');
  if (isTomorrow(d)) return i18n.t('date.tomorrow');
  return format(d, 'EEE d MMM');
}

export function formatTime(time: string): string {
  // "19:30" → "19:30"
  return time;
}

export function formatRelative(iso: string): string {
  try {
    const d = parseISO(iso);
    const diffMs = Date.now() - d.getTime();
    const sec = Math.round(diffMs / 1000);
    if (sec < 60) return i18n.t('date.justNow');
    const min = Math.round(sec / 60);
    if (min < 60) return i18n.t('date.minutesAgo', { count: min });
    const hr = Math.round(min / 60);
    if (hr < 24) return i18n.t('date.hoursAgo', { count: hr });
    return format(d, 'd MMM HH:mm');
  } catch {
    return iso;
  }
}

export function todayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}
