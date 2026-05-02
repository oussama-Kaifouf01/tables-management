import { format, parseISO, isToday, isTomorrow } from 'date-fns';

export function formatDate(input: string | Date): string {
  const d = typeof input === 'string' ? parseISO(input) : input;
  if (isToday(d)) return 'Today';
  if (isTomorrow(d)) return 'Tomorrow';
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
    if (sec < 60) return 'just now';
    const min = Math.round(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.round(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return format(d, 'd MMM HH:mm');
  } catch {
    return iso;
  }
}

export function todayDateString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}
