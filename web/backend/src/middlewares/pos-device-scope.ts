const ALLOWED_PREFIXES = [
  '/api/users/me',
  '/api/restaurants/me',
  '/api/pos',
  '/api/pos-order',
  '/api/pos-payment',
  '/api/menu-',
  '/api/dietary-tags',
  '/api/tables',
  '/api/areas',
  '/api/bookings',
  '/api/booking-pre-order-items',
  '/api/customer-orders',
  '/api/opening-hours',
  // The portal's initial read-only sync also runs for an enrolled receiver.
  // Keep writes protected by the normal Strapi permissions/controllers.
  '/api/custom-fields',
];

export default (_config: unknown, { strapi }: { strapi: any }) => async (ctx: any, next: () => Promise<void>) => {
  const header = String(ctx.request.headers.authorization ?? '');
  if (!header.startsWith('Bearer ')) return next();
  const token = header.slice(7).trim();
  let payload: any;
  try {
    payload = await strapi.plugin('users-permissions').service('jwt').verify(token);
  } catch {
    return next();
  }
  if (payload?.tokenType !== 'pos_device') return next();

  const path = String(ctx.path ?? '');
  if (path.startsWith('/api/pos-device-enrollment') || path.startsWith('/api/pos-devices')) {
    ctx.status = 403;
    ctx.body = { error: { status: 403, name: 'ForbiddenError', message: 'POS devices cannot administer device enrollment.' } };
    return;
  }
  if (!ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    ctx.status = 403;
    ctx.body = { error: { status: 403, name: 'ForbiddenError', message: 'This POS device cannot access portal APIs.' } };
    return;
  }

  const device = await strapi.documents('api::pos-device.pos-device').findOne({
    documentId: payload.posDeviceId,
    fields: ['documentId', 'deviceName', 'sequencePrefix', 'posType', 'slotSettings', 'cashierPermissions', 'cashierAccessVersion', 'visibleOrderLimit', 'trackCovers', 'expenseCategories', 'staffAccess', 'status', 'tokenVersion'],
    populate: { restaurant: { fields: ['documentId'] } },
  });
  if (!device || device.status !== 'active' || Number(device.tokenVersion) !== Number(payload.tokenVersion)) {
    ctx.status = 401;
    ctx.body = { error: { status: 401, name: 'UnauthorizedError', message: 'This POS device has been revoked.' } };
    return;
  }
  if (device.restaurant?.documentId !== payload.restaurantId) {
    ctx.status = 401;
    ctx.body = { error: { status: 401, name: 'UnauthorizedError', message: 'POS device restaurant scope is invalid.' } };
    return;
  }
  if (!device.sequencePrefix) {
    const devices = await strapi.documents('api::pos-device.pos-device').findMany({
      filters: { restaurant: { documentId: { $eq: payload.restaurantId } } }, fields: ['documentId'], sort: ['createdAt:asc'], pagination: { pageSize: 1000 },
    });
    let value = Math.max(0, devices.findIndex((candidate: any) => candidate.documentId === device.documentId));
    let prefix = '';
    do { prefix = String.fromCharCode(65 + (value % 26)) + prefix; value = Math.floor(value / 26) - 1; } while (value >= 0);
    device.sequencePrefix = prefix;
    await strapi.documents('api::pos-device.pos-device').update({ documentId: device.documentId, data: { sequencePrefix: prefix } });
  }
  ctx.state.posDevice = { documentId: device.documentId, deviceName: device.deviceName, sequencePrefix: device.sequencePrefix, posType: device.posType, slotSettings: device.slotSettings, cashierPermissions: device.cashierPermissions, cashierAccessVersion: device.cashierAccessVersion, visibleOrderLimit: device.visibleOrderLimit, trackCovers: device.trackCovers !== false, expenseCategories: device.expenseCategories, staffAccess: device.staffAccess, staffRequired: Array.isArray(device.staffAccess) && device.staffAccess.some((entry: any) => entry.enabled !== false), restaurantId: payload.restaurantId };
  await next();
};
