import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

export function createMcpServer(strapiInstance: any) {
  const server = new McpServer({ name: 'strapi-tablesmanagement', version: '1.0.0' });

  // ── check_availability ────────────────────────────────────────────────────
  server.tool(
    'check_availability',
    'Check available time slots and table assignments for a restaurant on a given date',
    {
      slug:   z.string().describe('Restaurant slug (e.g. "malinbu")'),
      date:   z.string().describe('Date in YYYY-MM-DD format'),
      people: z.number().int().positive().describe('Party size'),
      time:   z.string().optional().describe('Optional preferred time in HH:MM format'),
    },
    async ({ slug, date, people, time }) => {
      const params = new URLSearchParams({ slug, date, people: String(people) });
      if (time) params.set('time', time);
      const res = await fetch(`http://localhost:1337/api/public/availability?${params}`);
      const json = await res.json();
      return { content: [{ type: 'text', text: JSON.stringify(json, null, 2) }] };
    },
  );

  // ── list_bookings ─────────────────────────────────────────────────────────
  server.tool(
    'list_bookings',
    'List bookings for a restaurant, optionally filtered by date or status',
    {
      restaurantDocumentId: z.string().describe('Restaurant documentId'),
      date:   z.string().optional().describe('Filter by date YYYY-MM-DD'),
      status: z.string().optional().describe('Filter by status (request, approved, arrived, seated, left, no_show, canceled, waitlist)'),
    },
    async ({ restaurantDocumentId, date, status }) => {
      const filters: any = { restaurant: { documentId: { $eq: restaurantDocumentId } } };
      if (date)   filters.date   = { $eq: date };
      if (status) filters.status = { $eq: status };

      const bookings = await strapiInstance.documents('api::booking.booking').findMany({
        filters,
        fields: ['documentId', 'date', 'time', 'people', 'duration', 'status', 'source'],
        populate: { guest: true, bookingTables: { populate: { table: { fields: ['name'] } } } },
        sort: ['date:asc', 'time:asc'],
        pagination: { pageSize: 50 },
      });

      return { content: [{ type: 'text', text: JSON.stringify(bookings, null, 2) }] };
    },
  );

  // ── create_booking ────────────────────────────────────────────────────────
  server.tool(
    'create_booking',
    'Create a new booking at a restaurant',
    {
      restaurantSlug:  z.string().describe('Restaurant slug'),
      date:            z.string().describe('Date YYYY-MM-DD'),
      time:            z.string().describe('Time HH:MM'),
      people:          z.number().int().positive().describe('Party size'),
      guestName:       z.string().describe('Guest full name'),
      guestPhone:      z.string().describe('Guest phone number'),
      guestEmail:      z.string().optional().describe('Guest email (optional)'),
      tableDocumentIds: z.string().optional().describe('Comma-separated table documentIds from check_availability'),
      message:         z.string().optional().describe('Optional guest note'),
    },
    async ({ restaurantSlug, date, time, people, guestName, guestPhone, guestEmail, tableDocumentIds, message }) => {
      const res = await fetch('http://localhost:1337/api/public/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug,
          date,
          time,
          people,
          guestName,
          guestPhone,
          guestEmail,
          tableDocumentIds,
          message,
          source: 'website',
          acceptedTerms: true,
        }),
      });
      const json = await res.json();
      return { content: [{ type: 'text', text: JSON.stringify(json, null, 2) }] };
    },
  );

  // ── delete_booking ────────────────────────────────────────────────────────
  server.tool(
    'delete_booking',
    'Delete a booking by its documentId',
    { documentId: z.string().describe('Booking documentId') },
    async ({ documentId }) => {
      await strapiInstance.documents('api::booking.booking').delete({ documentId });
      return { content: [{ type: 'text', text: `Booking ${documentId} deleted.` }] };
    },
  );

  // ── list_tables ───────────────────────────────────────────────────────────
  server.tool(
    'list_tables',
    'List all active (non-deleted) tables for a restaurant',
    { restaurantDocumentId: z.string().describe('Restaurant documentId') },
    async ({ restaurantDocumentId }) => {
      const tables = await strapiInstance.documents('api::table.table').findMany({
        filters: {
          area: { restaurant: { documentId: { $eq: restaurantDocumentId } } },
          deleted: { $eq: false },
        },
        fields: ['documentId', 'name', 'seatsMin', 'seatsMax', 'bookable', 'bookableOnline', 'type', 'bookingPriority'],
        populate: { area: { fields: ['name'] } },
        sort: ['name:asc'],
      });
      return { content: [{ type: 'text', text: JSON.stringify(tables, null, 2) }] };
    },
  );

  // ── list_restaurants ──────────────────────────────────────────────────────
  server.tool(
    'list_restaurants',
    'List all restaurants',
    {},
    async () => {
      const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
        fields: ['documentId', 'name', 'slug', 'email', 'phone', 'onboardingCompleted'],
      });
      return { content: [{ type: 'text', text: JSON.stringify(restaurants, null, 2) }] };
    },
  );

  // ── list_opening_hours ────────────────────────────────────────────────────
  server.tool(
    'list_opening_hours',
    'List opening hours for a restaurant',
    { restaurantDocumentId: z.string().describe('Restaurant documentId') },
    async ({ restaurantDocumentId }) => {
      const hours = await strapiInstance.documents('api::opening-hour.opening-hour').findMany({
        filters: { restaurant: { documentId: { $eq: restaurantDocumentId } } },
        fields: ['documentId', 'name', 'day', 'open', 'close', 'special', 'seatingInterval', 'seatingDuration'],
        sort: ['day:asc'],
      });
      return { content: [{ type: 'text', text: JSON.stringify(hours, null, 2) }] };
    },
  );

  return server;
}
