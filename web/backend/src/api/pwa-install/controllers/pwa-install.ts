import { factories } from '@strapi/strapi';

function text(value: unknown, max = 300) {
  const trimmed = String(value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : '';
}

function normalizePhone(value: unknown) {
  const raw = text(value, 40);
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D+/g, '');
  return digits ? `${hasPlus ? '+' : ''}${digits}` : '';
}

function requestIp(ctx: any) {
  const forwarded = ctx.get?.('x-forwarded-for');
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return ctx.ip ?? null;
}

async function getOwnerRestaurant(strapiInstance: any, userId: number) {
  const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
    filters: { user: { id: { $eq: userId } } },
    fields: ['documentId', 'name', 'slug'],
    pagination: { pageSize: 1 },
  });
  return restaurants?.[0] ?? null;
}

export default factories.createCoreController('api::pwa-install.pwa-install' as any, ({ strapi }) => ({
  async trackPublicInstall(ctx: any) {
    const body = (ctx.request.body?.data ?? ctx.request.body ?? {}) as Record<string, unknown>;
    const restaurantSlug = text(body.restaurantSlug, 120);
    const installId = text(body.installId, 160);
    if (!restaurantSlug) return ctx.badRequest('restaurantSlug is required.');
    if (!installId) return ctx.badRequest('installId is required.');

    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      filters: { slug: { $eq: restaurantSlug } },
      fields: ['documentId', 'name', 'slug'],
      pagination: { pageSize: 1 },
    });
    const restaurant = restaurants?.[0];
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const now = new Date().toISOString();
    const customerName = text(body.customerName, 160);
    const customerPhone = normalizePhone(body.customerPhone);
    const customerEmail = text(body.customerEmail, 180).toLowerCase();
    const source = text(body.source, 80) || 'unknown';

    const existing = await (strapi as any).documents('api::pwa-install.pwa-install').findMany({
      filters: {
        restaurant: { documentId: { $eq: restaurant.documentId } },
        installId: { $eq: installId },
      },
      fields: ['documentId', 'launchCount', 'firstInstalledAt', 'lastCustomerUpdateAt', 'customerName', 'customerPhone', 'customerEmail', 'metadata'],
      pagination: { pageSize: 1 },
    });
    const current = existing?.[0] ?? null;
    const hasCustomerUpdate = Boolean(customerName || customerPhone || customerEmail);
    const metadata = {
      ...(current?.metadata && typeof current.metadata === 'object' ? current.metadata : {}),
      ipAddress: requestIp(ctx),
      lastSource: source,
    };

    const data = {
      installId,
      restaurant: restaurant.documentId,
      platform: text(body.platform, 80) || null,
      displayMode: text(body.displayMode, 80) || null,
      source,
      userAgent: ctx.get?.('user-agent') ?? null,
      firstInstalledAt: current?.firstInstalledAt ?? now,
      lastSeenAt: now,
      lastCustomerUpdateAt: hasCustomerUpdate ? now : current?.lastCustomerUpdateAt ?? null,
      launchCount: Math.max(0, Number(current?.launchCount ?? 0) || 0) + 1,
      customerName: customerName || current?.customerName || null,
      customerPhone: customerPhone || current?.customerPhone || null,
      customerEmail: customerEmail || current?.customerEmail || null,
      metadata,
    };

    const saved = current
      ? await (strapi as any).documents('api::pwa-install.pwa-install').update({
          documentId: current.documentId,
          data,
        })
      : await (strapi as any).documents('api::pwa-install.pwa-install').create({ data });

    return ctx.send({
      data: {
        documentId: saved.documentId,
        installId: saved.installId,
        linkedCustomer: Boolean(saved.customerName || saved.customerPhone || saved.customerEmail),
      },
    });
  },

  async findMine(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const restaurant = await getOwnerRestaurant(strapi as any, user.id);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    const installs = await (strapi as any).documents('api::pwa-install.pwa-install').findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: [
        'documentId',
        'installId',
        'platform',
        'displayMode',
        'source',
        'customerName',
        'customerPhone',
        'customerEmail',
        'firstInstalledAt',
        'lastSeenAt',
        'lastCustomerUpdateAt',
        'launchCount',
      ],
      sort: ['lastSeenAt:desc'],
      pagination: { pageSize: 500 },
    });

    const linked = (installs ?? []).filter((install: any) => install.customerName || install.customerPhone || install.customerEmail).length;
    return ctx.send({
      data: {
        restaurant: {
          documentId: restaurant.documentId,
          name: restaurant.name,
          slug: restaurant.slug,
        },
        summary: {
          total: installs?.length ?? 0,
          linkedCustomers: linked,
          anonymous: Math.max(0, (installs?.length ?? 0) - linked),
        },
        installs: installs ?? [],
      },
    });
  },
}));
