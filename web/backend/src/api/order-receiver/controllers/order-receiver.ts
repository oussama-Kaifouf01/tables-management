import { randomUUID } from 'node:crypto';
import { receiverNumbers, withReceiverLock } from '../../../services/receiverNumbering';
import { bindSunmiPrinter } from '../../../services/sunmiCloud';

function permitted(ctx: any, permission: string) {
  const permissions = ctx.state.posDevice?.cashierPermissions;
  if (!Array.isArray(permissions) || permissions.includes(permission)) return true;
  ctx.forbidden(`This POS is not allowed to perform '${permission}'.`);
  return false;
}

async function scope(ctx: any) {
  const deviceRestaurantId = ctx.state.posDevice?.restaurantId;
  if (!ctx.state.user?.id && !deviceRestaurantId) { ctx.unauthorized(); return null; }
  const restaurants = await strapi.documents('api::restaurant.restaurant').findMany({
    filters: deviceRestaurantId
      ? { documentId: deviceRestaurantId }
      : { user: { id: ctx.state.user.id } },
    fields: ['documentId', 'timezoneId'], pagination: { pageSize: 1 },
  });
  const restaurant = restaurants[0];
  if (!restaurant || (ctx.state.posDevice && ctx.state.posDevice.posType !== 'order_receiver')) { ctx.forbidden(); return null; }
  const requestedDevice = ctx.state.posDevice?.documentId || ctx.request.body?.deviceId || ctx.query.deviceId;
  const devices = await strapi.documents('api::pos-device.pos-device' as any).findMany({
    filters: { restaurant: { documentId: restaurant.documentId }, posType: 'order_receiver', ...(requestedDevice ? { documentId: requestedDevice } : {}) },
    fields: ['documentId', 'deviceName', 'printerConfig', 'status'], pagination: { pageSize: 100 },
  });
  const device = devices.find((d: any) => !['revoked', 'deleted'].includes(d.status));
  if (!device || (!requestedDevice && devices.length > 1)) { ctx.badRequest('Select an order receiver POS.'); return null; }
  return { restaurant, device };
}

export default {
  async transition(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    const { orderId, expectedStatus, status, date, time, estimatedReadyMinutes } = ctx.request.body ?? {};
    if (!permitted(ctx, ['canceled', 'no_show'].includes(status) ? 'orders.void' : 'orders.edit')) return;
    if (!orderId || typeof orderId !== 'string') return ctx.badRequest('Missing order.');
    if (status === 'approved' && (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? '') || (estimatedReadyMinutes != null && (!Number.isInteger(estimatedReadyMinutes) || estimatedReadyMinutes < 1 || estimatedReadyMinutes > 240)))) return ctx.badRequest('Invalid ready time.');
    const result = await withReceiverLock(scoped.restaurant.documentId, async () => {
      const service = strapi.documents('api::customer-order.customer-order' as any);
      const order = await service.findOne({ documentId: orderId, populate: { restaurant: { fields: ['documentId'] } } });
      if (order?.restaurant?.documentId !== scoped.restaurant.documentId) { ctx.forbidden(); return null; }
      const allowed: Record<string, string[]> = { request: ['approved', 'canceled'], approved: [order.fulfillmentMethod === 'delivery' ? 'in_delivery' : 'arrived', 'canceled', 'no_show'], arrived: [order.fulfillmentMethod === 'delivery' ? 'in_delivery' : 'left', 'canceled', 'no_show'], in_delivery: ['left', 'canceled'] };
      if (order.status !== expectedStatus || !allowed[order.status]?.includes(status)) { ctx.conflict('This order changed. Refresh before trying again.'); return null; }
      return service.update({ documentId: orderId, data: { status, ...(status === 'approved' ? { date, time, estimatedReadyMinutes: estimatedReadyMinutes ?? null } : {}) } as any });
    });
    if (result) ctx.send({ data: result });
  },
  async availability(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    if (!permitted(ctx, 'day.manage')) return;
    const mode = ctx.request.body?.mode;
    if (!['schedule', 'manual_on', 'manual_off'].includes(mode)) return ctx.badRequest('Invalid availability mode.');
    const minutes = Math.max(0, Math.min(1440, Number(ctx.request.body?.minutes) || 0));
    const data = { asapAvailabilityMode: mode, ...(mode !== 'schedule' ? { acceptAsapOrders: mode === 'manual_on' } : {}), asapManualUntil: minutes && mode !== 'schedule' ? new Date(Date.now() + minutes * 60000).toISOString() : null };
    await strapi.documents('api::restaurant.restaurant').update({ documentId: scoped.restaurant.documentId, data });
    ctx.send({ data });
  },
  async sync(ctx: any) {
    let scoped: any;
    try { scoped = await scope(ctx); } catch (error) {
      strapi.log.error('Order receiver scope failed', error);
      return ctx.internalServerError('Could not load the order receiver device.');
    }
    if (!scoped) return;
    // Printer ownership is persisted when the operator saves printer settings.
    // Sync must remain a read path so a newly enrolled terminal can load orders
    // even before its printer is configured.
    const date = String(ctx.request.body?.date ?? new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ctx.badRequest('Invalid date.');
    const orders: any[] = [];
    try {
      for (let start = 0; ; start += 100) {
        const page = await strapi.documents('api::customer-order.customer-order' as any).findMany({
        filters: { restaurant: { documentId: scoped.restaurant.documentId }, $and: [
          { $or: [{ date: { $gte: date } }, { status: { $in: ['request', 'approved', 'arrived', 'in_delivery'] } }] },
          { $or: [{ paymentMethod: { $ne: 'card' } }, { paymentStatus: { $in: ['paid', 'partially_refunded', 'refunded'] } }] },
        ] }, populate: { guest: true, preOrderItems: { populate: { menuItem: { populate: { category: true } }, variant: true } } },
        sort: ['createdAt:asc', 'documentId:asc'], start, limit: 100,
        });
        orders.push(...page); if (page.length < 100) break;
      }
    } catch (error) {
      strapi.log.error('Order receiver order query failed', error);
      return ctx.internalServerError('Could not load orders for this receiver.');
    }
    let numbering;
    try { numbering = await receiverNumbers(scoped.restaurant.documentId, orders.map(o => o.documentId)); } catch (error) {
      strapi.log.error('Order receiver numbering failed', error);
      const reason = error instanceof Error ? error.message : String(error);
      return ctx.internalServerError('Could not assign receiver order numbers.', { reason });
    }
    ctx.send({ data: { orders: orders.map(o => ({ ...o, receiverNumber: numbering.assignments[o.documentId], receiverTimezone: scoped.restaurant.timezoneId || 'Europe/Rome' })), counter: numbering.counter, device: scoped.device } });
  },
  async endDay(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    if (!permitted(ctx, 'day.manage')) return;
    ctx.send({ data: await receiverNumbers(scoped.restaurant.documentId, [], true) });
  },
  async printer(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    if (!permitted(ctx, 'printer.configure')) return;
    const { device, restaurant } = scoped;
    const body = ctx.request.body ?? {};
    if (body.action === 'bind') {
      const msn = device.printerConfig?.serialNumber;
      if (!msn) return ctx.badRequest('Link a printer first.');
      const result = await bindSunmiPrinter({ msn, shopId: restaurant.documentId });
      const success = String(result?.code) === '10000' && !result?.data?.subCode;
      await strapi.documents('api::pos-device.pos-device' as any).update({ documentId: device.documentId, data: { printerConfig: { ...device.printerConfig, bindStatus: success ? 'bound' : 'failed', lastBindResponse: result } } as any });
      if (!success) return ctx.badRequest(`SUNMI ${result?.data?.subCode ?? result?.code}: ${result?.msg ?? 'Binding failed'}`);
      return ctx.send({ data: { bound: true } });
    }
    const serialNumber = String(body.serialNumber ?? '').trim().toUpperCase();
    if (serialNumber && !/^[A-Z0-9-]{6,64}$/.test(serialNumber)) return ctx.badRequest('Invalid printer serial number.');
    const all = await strapi.documents('api::pos-device.pos-device' as any).findMany({ filters: { posType: 'order_receiver' }, fields: ['documentId', 'printerConfig'], limit: 10000 });
    if (serialNumber && all.some((d: any) => d.documentId !== device.documentId && d.printerConfig?.serialNumber === serialNumber)) return ctx.conflict('This serial number is already linked to another POS.');
    const printerConfig = { ...device.printerConfig, serialNumber, enabled: Boolean(serialNumber) && body.enabled !== false,
      provider: 'sunmi_nt311_cloud', model: 'NT311', receiverManaged: true,
      ...(serialNumber !== device.printerConfig?.serialNumber ? { bindStatus: 'unbound', lastBindResponse: null } : {}) };
    await strapi.documents('api::pos-device.pos-device' as any).update({ documentId: device.documentId, data: { printerConfig } as any });
    ctx.send({ data: printerConfig });
  },
  async print(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    if (!permitted(ctx, 'receipts.reprint')) return;
    const config = scoped.device.printerConfig;
    if (!config?.serialNumber || config.enabled === false) return ctx.badRequest('Link and enable a printer first.');
    const body = ctx.request.body ?? {};
    const text = String(body.text ?? '');
    if (!text || text.length > 20000) return ctx.badRequest('Invalid receipt.');
    const orderKey = String(body.orderId ?? '');
    if (orderKey) {
      const order = await strapi.documents('api::customer-order.customer-order' as any).findOne({ documentId: orderKey, populate: { restaurant: { fields: ['documentId'] } } });
      if (order?.restaurant?.documentId !== scoped.restaurant.documentId) return ctx.forbidden();
    }
    // An idempotency key is required for automatic prints; manual duplicates use
    // a new key only after the operator confirms them.
    const requestKey = String(body.requestKey ?? randomUUID());
    if (!/^[\w:.-]{1,180}$/.test(requestKey)) return ctx.badRequest('Invalid print request key.');
    const orderId = `${scoped.device.documentId}:${requestKey}`;
    const jobs = strapi.documents('api::sunmi-print-job.sunmi-print-job' as any);
    const job = await withReceiverLock(scoped.restaurant.documentId, async () => {
      const existing = await jobs.findMany({ filters: { orderId, msn: config.serialNumber }, limit: 1 });
      if (existing[0]) return existing[0];
      const payloadHex = `1b40${Buffer.from(text.replace(/\x1b|\x1d/g, ''), 'utf8').toString('hex')}0a0a0a1d5600`;
      return jobs.create({ data: { orderId, msn: config.serialNumber, payloadHex, status: 'pending', orderType: 1, orderCount: 1, restaurant: scoped.restaurant.documentId } as any });
    });
    ctx.send({ data: { documentId: job.documentId, orderId, status: job.status } });
  },
  async jobs(ctx: any) {
    const scoped = await scope(ctx); if (!scoped) return;
    if (!scoped.device.printerConfig?.serialNumber) return ctx.send({ data: [] });
    const jobs = await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).findMany({ filters: { restaurant: { documentId: scoped.restaurant.documentId }, msn: scoped.device.printerConfig.serialNumber }, fields: ['documentId', 'orderId', 'status', 'attempts', 'failureReason', 'printedAt', 'createdAt'], sort: ['createdAt:desc'], limit: 100 });
    ctx.send({ data: jobs });
  },
};
