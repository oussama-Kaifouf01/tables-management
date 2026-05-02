import type { Booking } from '../types/booking';

export interface GuestProfile {
  key: string;
  name: string;
  phone: string;
  email: string;
  bookings: Booking[];
  visitCount: number;
  totalPeople: number;
  noShowCount: number;
}

export function guestKey(booking: Pick<Booking, 'documentId' | 'guest'>): string {
  const phone = (booking.guest?.phone ?? '').replace(/\D/g, '');
  if (phone.length >= 6) return `phone:${phone}`;

  const email = (booking.guest?.email ?? '').toLowerCase().trim();
  if (email) return `email:${email}`;

  return `name:${(booking.guest?.name ?? '').toLowerCase().trim() || booking.documentId}`;
}

export function buildGuestProfiles(bookings: Booking[]): Map<string, GuestProfile> {
  const map = new Map<string, GuestProfile>();
  const sorted = [...bookings].sort((a, b) =>
    b.date === a.date ? b.time.localeCompare(a.time) : b.date.localeCompare(a.date),
  );

  for (const booking of sorted) {
    const key = guestKey(booking);
    const existing = map.get(key);

    if (!existing) {
      map.set(key, {
        key,
        name: booking.guest?.name ?? '',
        phone: booking.guest?.phone ?? '',
        email: booking.guest?.email ?? '',
        bookings: [booking],
        visitCount: 1,
        totalPeople: booking.people,
        noShowCount: booking.status === 'no_show' ? 1 : 0,
      });
      continue;
    }

    existing.bookings.push(booking);
    existing.visitCount += 1;
    existing.totalPeople += booking.people;
    existing.noShowCount += booking.status === 'no_show' ? 1 : 0;
    if (!existing.phone && booking.guest?.phone) existing.phone = booking.guest.phone;
    if (!existing.email && booking.guest?.email) existing.email = booking.guest.email;
  }

  return map;
}

export function getProfileNoShowCount(profile: GuestProfile | undefined, excludeDocumentId?: string): number {
  if (!profile) return 0;
  return profile.bookings.filter(
    (booking) => booking.status === 'no_show' && booking.documentId !== excludeDocumentId,
  ).length;
}
