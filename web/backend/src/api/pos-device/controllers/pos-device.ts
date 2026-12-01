import crypto from 'crypto';

const STORE_KEY = 'pos_device_enrollments_v1';
const ENROLLMENT_TTL_MS = 10 * 60 * 1000;
const DEFAULT_PERMISSIONS = [
  'pos.orders.read',
  'pos.orders.write',
  'pos.payments.cash',
  'pos.menu.read',
  'pos.print',
];

type Enrollment = {
  sessionId: string;
  secretHash: string;
  code: string;
  deviceId: string;
  deviceName: string;
  platform: 'web' | 'windows' | 'android' | 'ios';
  createdAt: string;
  expiresAt: string;
  approvedAt?: string;
  consumedAt?: string;
  userId?: number;
  restaurantDocumentId?: string;
  deviceDocumentId?: string;
};

type EnrollmentStore = Record<string, Enrollment>;

function sha256(value: string) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function alphabeticPrefix(index: number) {
  let value = Math.max(0, index);
  let output = '';
  do { output = String.fromCharCode(65 + (value % 26)) + output; value = Math.floor(value / 26) - 1; } while (value >= 0);
  return output;
}

function storeApi() {
  return strapi.store({ type: 'plugin', name: 'users-permissions' });
}

async function readStore(): Promise<EnrollmentStore> {
  const value = await storeApi().get({ key: STORE_KEY });
  return value && typeof value === 'object' && !Array.isArray(value) ? value as EnrollmentStore : {};
}

async function writeStore(value: EnrollmentStore) {
  const oldest = Date.now() - 60 * 60 * 1000;
  const retained = Object.fromEntries(Object.entries(value).filter(([, entry]) => {
    return new Date(entry.expiresAt).getTime() > oldest && !entry.consumedAt;
  }));
  await storeApi().set({ key: STORE_KEY, value: retained });
}

function publicUser(user: any) {
  return { id: user.id, username: user.username, email: user.email, fullName: user.fullName ?? null };
}

function normalizePOSDeviceType(value: unknown): string {
  const type = String(value ?? 'hybrid').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(type) ? type : 'hybrid';
}

function normalizeSlotSettings(value: any) {
  const source = value && typeof value === 'object' ? value : {};
  const intervalMinutes = [5, 10, 15, 20, 30, 45, 60, 90, 120].includes(Number(source.intervalMinutes)) ? Number(source.intervalMinutes) : 60;
  const defaultCapacity = Math.min(999, Math.max(1, Math.floor(Number(source.defaultCapacity) || 10)));
  const time = (candidate: unknown, fallback: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(candidate ?? '')) ? String(candidate) : fallback;
  return {
    intervalMinutes,
    defaultCapacity,
    startTime: time(source.startTime, '09:00'),
    endTime: time(source.endTime, '23:00'),
    allowOverbooking: source.allowOverbooking === true,
    ...(source.capacityOverrides && typeof source.capacityOverrides === 'object' ? { capacityOverrides: source.capacityOverrides } : {}),
  };
}

async function ownerRestaurant(userId: number) {
  const rows = await strapi.documents('api::restaurant.restaurant').findMany({
    filters: { user: { id: { $eq: userId } } },
    fields: ['documentId', 'name', 'slug'],
    pagination: { pageSize: 1 },
  });
  return rows?.[0] ?? null;
}

export default {
  async startEnrollment(ctx: any) {
    const body = ctx.request.body ?? {};
    const deviceId = String(body.deviceId ?? '').trim();
    const deviceName = String(body.deviceName ?? '').trim() || 'POS terminal';
    const platform = ['web', 'windows', 'android', 'ios'].includes(body.platform) ? body.platform : 'web';
    if (!deviceId) return ctx.badRequest('deviceId is required');

    const sessions = await readStore();
    const sessionId = crypto.randomUUID();
    const secret = crypto.randomBytes(32).toString('base64url');
    let code = '';
    do code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    while (Object.values(sessions).some((entry) => entry.code === code && new Date(entry.expiresAt).getTime() > Date.now()));

    const expiresAt = new Date(Date.now() + ENROLLMENT_TTL_MS).toISOString();
    sessions[sessionId] = {
      sessionId,
      secretHash: sha256(secret),
      code,
      deviceId,
      deviceName,
      platform,
      createdAt: new Date().toISOString(),
      expiresAt,
    };
    await writeStore(sessions);

    return ctx.send({ data: {
      sessionId,
      secret,
      code,
      expiresAt,
      qrPayload: `${String(process.env.FRONTEND_URL || 'https://app.sheanswers.com').replace(/\/$/, '')}/pos?posCode=${code}`,
    } });
  },

  async approveEnrollment(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const code = String(ctx.request.body?.code ?? '').replace(/\D/g, '');
    if (code.length !== 6) return ctx.badRequest('Enter the six-digit pairing code.');
    const targetDocumentId = String(ctx.request.body?.posDeviceDocumentId ?? '').trim();
    if (!targetDocumentId) return ctx.badRequest('Choose the POS system that this device should use.');

    const restaurant = await ownerRestaurant(userId);
    if (!restaurant) return ctx.badRequest('Complete restaurant setup before pairing a POS.');
    const sessions = await readStore();
    const enrollment = Object.values(sessions).find((entry) => entry.code === code && !entry.approvedAt && !entry.consumedAt);
    if (!enrollment || new Date(enrollment.expiresAt).getTime() <= Date.now()) return ctx.badRequest('Pairing code is invalid or expired.');

    const physicalDeviceMatches = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { deviceId: { $eq: enrollment.deviceId } },
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });
    if (physicalDeviceMatches.some((device: any) => device.documentId !== targetDocumentId)) {
      return ctx.badRequest('This physical device is already linked to another POS.');
    }
    const targets = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: targetDocumentId }, user: { id: { $eq: userId } }, restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId', 'deviceName', 'posType', 'station', 'status', 'tokenVersion', 'sequencePrefix', 'slotSettings'],
      pagination: { pageSize: 1 },
    });
    const target = targets?.[0];
    if (!target) return ctx.notFound('POS system not found.');
    if (target.status !== 'unlinked') return ctx.badRequest('This POS system is already linked to a device. Unlink it before assigning another device.');
    const data = {
      deviceId: enrollment.deviceId,
      deviceName: target.deviceName,
      posType: target.posType,
      platform: enrollment.platform,
      station: target.station || 'front-counter',
      sequencePrefix: target.sequencePrefix,
      slotSettings: target.slotSettings,
      permissions: DEFAULT_PERMISSIONS,
      status: 'active',
      tokenVersion: Number(target.tokenVersion ?? 0) + 1,
      lastSeenAt: new Date().toISOString(),
      restaurant: restaurant.documentId,
      user: userId,
    };
    const deviceDocuments: any = strapi.documents('api::pos-device.pos-device' as any);
    const device = await deviceDocuments.update({ documentId: target.documentId, data });

    enrollment.approvedAt = new Date().toISOString();
    enrollment.userId = userId;
    enrollment.restaurantDocumentId = restaurant.documentId;
    enrollment.deviceDocumentId = device.documentId;
    sessions[enrollment.sessionId] = enrollment;
    await writeStore(sessions);
    return ctx.send({ data: { approved: true, device: { documentId: device.documentId, deviceName: data.deviceName, posType: data.posType, slotSettings: data.slotSettings } } });
  },

  async enrollmentStatus(ctx: any) {
    const sessionId = String(ctx.request.body?.sessionId ?? '');
    const secret = String(ctx.request.body?.secret ?? '');
    const sessions = await readStore();
    const enrollment = sessions[sessionId];
    if (!enrollment || !secret || enrollment.secretHash !== sha256(secret)) return ctx.badRequest('Invalid enrollment session.');
    if (new Date(enrollment.expiresAt).getTime() <= Date.now()) return ctx.send({ data: { status: 'expired' } });
    if (!enrollment.approvedAt || !enrollment.userId || !enrollment.deviceDocumentId) return ctx.send({ data: { status: 'pending' } });
    if (enrollment.consumedAt) return ctx.badRequest('Enrollment credentials have already been claimed.');

    const [user, device, restaurant] = await Promise.all([
      (strapi as any).db.query('plugin::users-permissions.user').findOne({ where: { id: enrollment.userId } }),
      strapi.documents('api::pos-device.pos-device' as any).findOne({ documentId: enrollment.deviceDocumentId }),
      strapi.documents('api::restaurant.restaurant').findOne({ documentId: enrollment.restaurantDocumentId, fields: ['documentId', 'name', 'slug'] }),
    ]);
    if (!user || !device || device.status !== 'active') return ctx.unauthorized('Device enrollment is no longer active.');
    const jwt = await (strapi as any).plugin('users-permissions').service('jwt').issue({
      id: user.id,
      tokenType: 'pos_device',
      posDeviceId: device.documentId,
      restaurantId: restaurant.documentId,
      tokenVersion: device.tokenVersion,
    });
    enrollment.consumedAt = new Date().toISOString();
    sessions[sessionId] = enrollment;
    await writeStore(sessions);
    return ctx.send({ data: { status: 'approved', jwt, user: publicUser(user), restaurant, device: {
      documentId: device.documentId,
      deviceName: device.deviceName,
      posType: device.posType ?? 'hybrid',
      station: device.station,
      permissions: device.permissions,
      sequencePrefix: device.sequencePrefix,
      slotSettings: device.slotSettings,
    } } });
  },

  async listDevices(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const restaurantId = String(ctx.query?.restaurantId ?? '').trim();
    const devices = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { user: { id: { $eq: userId } }, ...(restaurantId ? { restaurant: { documentId: { $eq: restaurantId } } } : {}) },
      fields: ['documentId', 'deviceId', 'deviceName', 'posType', 'platform', 'status', 'station', 'sequencePrefix', 'permissions', 'slotSettings', 'lastSeenAt', 'deletedAt', 'statusBeforeDeletion', 'createdAt'],
      populate: { restaurant: { fields: ['documentId', 'name'] } },
      sort: ['createdAt:desc'],
      pagination: { pageSize: 100 },
    });
    return ctx.send({ data: devices });
  },

  async createDevice(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const restaurant = await ownerRestaurant(userId);
    if (!restaurant) return ctx.badRequest('Complete restaurant setup before creating a POS.');
    const deviceName = String(ctx.request.body?.deviceName ?? '').trim();
    if (!deviceName) return ctx.badRequest('POS name is required.');
    const restaurantDevices = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { restaurant: { documentId: { $eq: restaurant.documentId } } },
      fields: ['documentId'], pagination: { pageSize: 1000 },
    });
    const device = await strapi.documents('api::pos-device.pos-device' as any).create({
      data: {
        deviceName,
        posType: normalizePOSDeviceType(ctx.request.body?.posType),
        slotSettings: normalizeSlotSettings(ctx.request.body?.slotSettings),
        station: String(ctx.request.body?.station ?? '').trim() || 'front-counter',
        sequencePrefix: alphabeticPrefix(restaurantDevices.length),
        permissions: DEFAULT_PERMISSIONS,
        status: 'unlinked',
        tokenVersion: 0,
        restaurant: restaurant.documentId,
        user: userId,
      },
    });
    return ctx.send({ data: device });
  },

  async revokeDevice(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const rows = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: ctx.params.id }, user: { id: { $eq: userId } } },
      fields: ['documentId', 'tokenVersion', 'status'],
      pagination: { pageSize: 1 },
    });
    if (!rows?.[0] || rows[0].status === 'deleted') return ctx.notFound('POS device not found.');
    const deviceDocuments: any = strapi.documents('api::pos-device.pos-device' as any);
    const device = await deviceDocuments.update({
      documentId: rows[0].documentId,
      data: { deviceId: null, status: 'unlinked', tokenVersion: Number(rows[0].tokenVersion ?? 1) + 1, lastSeenAt: null },
    });
    return ctx.send({ data: { documentId: device.documentId, status: 'unlinked' } });
  },

  async updateDeviceStatus(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const status = String(ctx.request.body?.status ?? '');
    if (!['active', 'disabled'].includes(status)) return ctx.badRequest('Status must be active or disabled.');
    const rows = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: ctx.params.id }, user: { id: { $eq: userId } } },
      fields: ['documentId', 'status'],
      pagination: { pageSize: 1 },
    });
    if (!rows?.[0] || ['revoked', 'deleted', 'unlinked'].includes(rows[0].status)) return ctx.notFound('Linked POS device not found.');
    const device = await strapi.documents('api::pos-device.pos-device' as any).update({
      documentId: rows[0].documentId,
      data: { status } as any,
    });
    return ctx.send({ data: { documentId: device.documentId, status: device.status } });
  },

  async updateSlotSettings(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const rows = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: ctx.params.id }, user: { id: { $eq: userId } } },
      fields: ['documentId', 'posType'], pagination: { pageSize: 1 },
    });
    if (!rows?.[0]) return ctx.notFound('POS system not found.');
    if (rows[0].posType !== 'slot_driven') return ctx.badRequest('Slot settings only apply to slot-driven POS systems.');
    const slotSettings = normalizeSlotSettings(ctx.request.body);
    const device = await strapi.documents('api::pos-device.pos-device' as any).update({
      documentId: rows[0].documentId, data: { slotSettings } as any,
    });
    return ctx.send({ data: { documentId: device.documentId, slotSettings: device.slotSettings } });
  },

  async trashDevice(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const rows = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: ctx.params.id }, user: { id: { $eq: userId } } },
      fields: ['documentId', 'status'], pagination: { pageSize: 1 },
    });
    const current = rows?.[0];
    if (!current || current.status === 'deleted') return ctx.notFound('POS system not found.');
    const previousStatus = ['active', 'disabled', 'unlinked'].includes(current.status) ? current.status : 'unlinked';
    const device = await strapi.documents('api::pos-device.pos-device' as any).update({
      documentId: current.documentId,
      data: { status: 'deleted', statusBeforeDeletion: previousStatus, deletedAt: new Date().toISOString() } as any,
    });
    return ctx.send({ data: { documentId: device.documentId, status: 'deleted', deletedAt: device.deletedAt } });
  },

  async restoreDevice(ctx: any) {
    const userId = ctx.state.user?.id;
    if (!userId) return ctx.unauthorized();
    const rows = await strapi.documents('api::pos-device.pos-device' as any).findMany({
      filters: { documentId: { $eq: ctx.params.id }, user: { id: { $eq: userId } } },
      fields: ['documentId', 'status', 'statusBeforeDeletion', 'deviceId'], pagination: { pageSize: 1 },
    });
    const current = rows?.[0];
    if (!current || current.status !== 'deleted') return ctx.notFound('Deleted POS system not found.');
    const savedStatus = String(current.statusBeforeDeletion ?? '');
    const status = current.deviceId && ['active', 'disabled'].includes(savedStatus) ? savedStatus : 'unlinked';
    const device = await strapi.documents('api::pos-device.pos-device' as any).update({
      documentId: current.documentId,
      data: { status, statusBeforeDeletion: null, deletedAt: null } as any,
    });
    return ctx.send({ data: { documentId: device.documentId, status: device.status } });
  },
};
