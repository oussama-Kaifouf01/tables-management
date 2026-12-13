import crypto from 'node:crypto';

const appId = () => String(process.env.SUNMI_APP_ID ?? '').trim();
const appKey = () => String(process.env.SUNMI_APP_KEY ?? '').trim();

function sign(params: Record<string, unknown>) {
  const base = Object.keys(params).filter((key) => key !== 'sign' && params[key] !== undefined && params[key] !== null).sort().map((key) => `${key}=${String(params[key])}`).join('&');
  return crypto.createHash('md5').update(`${base}${appKey()}`).digest('hex').toUpperCase();
}

function validSunmiRequest(query: Record<string, unknown>) {
  if (!appId() || !appKey() || String(query.app_id ?? '') !== appId()) return false;
  const provided = String(query.sign ?? '').toUpperCase();
  const expected = sign(query);
  return provided.length === expected.length && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function response(data: unknown, msg = '') { return { code: 0, data, msg }; }

function printerQuery(ctx: any) {
  return String(ctx.query?.msn ?? '').trim().toUpperCase();
}

export default {
  async getPrintTicketOrderId(ctx: any) {
    if (!validSunmiRequest(ctx.query ?? {})) return ctx.unauthorized('Invalid Sunmi signature.');
    const msn = printerQuery(ctx);
    if (!msn) return ctx.badRequest('msn is required.');
    const jobs = await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).findMany({ filters: { msn: { $eq: msn }, status: { $eq: 'pending' } }, fields: ['orderId'], sort: ['createdAt:asc'], pagination: { pageSize: 5 } });
    return ctx.send(response(jobs.map((job: any) => job.orderId)));
  },

  async getPrintTicketInfo(ctx: any) {
    if (!validSunmiRequest(ctx.query ?? {})) return ctx.unauthorized('Invalid Sunmi signature.');
    const msn = printerQuery(ctx);
    const orderId = String(ctx.query?.orderId ?? '').trim();
    const rows = await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).findMany({ filters: { msn: { $eq: msn }, orderId: { $eq: orderId }, status: { $in: ['pending', 'printing'] } }, pagination: { pageSize: 1 } });
    const job = rows[0];
    if (!job) return ctx.send(response(null, 'Print job not found.'));
    await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).update({ documentId: job.documentId, data: { status: 'printing', attempts: Number(job.attempts ?? 0) + 1 } as any });
    return ctx.send(response({ voiceCnt: 0, voice: '', voiceUrl: '', orderCnt: job.orderCount ?? 1, orderType: job.orderType ?? 1, data: job.payloadHex }));
  },

  async updatePrintTicketStatus(ctx: any) {
    if (!validSunmiRequest(ctx.query ?? {})) return ctx.unauthorized('Invalid Sunmi signature.');
    const msn = printerQuery(ctx);
    const orderId = String(ctx.query?.orderId ?? '').trim();
    const status = Number(ctx.query?.status ?? 0);
    const rows = await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).findMany({ filters: { msn: { $eq: msn }, orderId: { $eq: orderId } }, pagination: { pageSize: 1 } });
    if (rows[0]) await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).update({ documentId: rows[0].documentId, data: { status: status === 1 ? 'success' : 'failed', printedAt: status === 1 ? new Date() : null, failureReason: status === 1 ? null : `Sunmi status ${status}` } as any });
    return ctx.send(response(null));
  },

  async createTestPrint(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const msn = String(ctx.request.body?.msn ?? '').trim().toUpperCase();
    const text = String(ctx.request.body?.text ?? 'THIS IS A TEST').slice(0, 500);
    if (!/^[A-Z0-9-]{6,64}$/.test(msn)) return ctx.badRequest('A valid NT311 serial number is required.');
    const devices = await strapi.documents('api::pos-device.pos-device' as any).findMany({ filters: { user: { id: { $eq: userId } }, posType: { $eq: 'order_receiver' } }, fields: ['documentId', 'printerConfig'], populate: { restaurant: { fields: ['documentId'] } }, pagination: { pageSize: 100 } });
    const device = devices.find((entry: any) => entry.printerConfig?.serialNumber === msn);
    if (!device) return ctx.forbidden('This printer is not linked to one of your order receiver POS systems.');
    const orderId = `TEST-${Date.now()}`;
    const payloadHex = `${Buffer.from(text, 'utf8').toString('hex')}0a`;
    const job = await strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).create({ data: { orderId, msn, payloadHex, status: 'pending', orderType: 1, orderCount: 1, restaurant: device.restaurant.documentId } });
    return ctx.send({ data: { documentId: job.documentId, orderId, msn, status: 'pending' } });
  },
};
