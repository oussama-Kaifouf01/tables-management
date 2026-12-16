import { callerIdentityActivatedAt } from './services/sheAnswersCallerIdentity';
import type { Core } from '@strapi/strapi';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { createMcpServer } from './mcp/server';
import { Server as SocketIOServer } from 'socket.io';
import { WebSocket as WsClient, WebSocketServer } from 'ws';
import * as el from './services/elevenlabs';
import { recordSunmiDiagnosticEvent } from './services/sunmiDiagnostics';
import { isNtfyConfigured, notifyRestaurantTopicReady } from './services/ntfy';
import { seedDeliveryStreetRegistry } from './services/deliveryStreetSeed';

const CONTENT_TYPES = [
  'restaurant',
  'api-key',
  'area',
  'opening-hour',
  'table',
  'table-combination',
  'customer',
  'custom-field',
  'choice-option',
  'booking',
  'customer-order',
  'booking-table',
  'booking-custom-field',
  'comment',
  'guest-feedback',
  'floor-plan-layout',
  'booking-page-config',
  'booking-pre-order-item',
  'coupon',
  // POS
  'menu-category',
  'menu-item',
  'dietary-tag',
  'menu-item-variant',
  'menu-modifier',
  'pos-order',
  'pos-order-item',
  'pos-payment',
  'cash-session',
  'pos-audit-log',
  'pos-day-session',
  'pos-device',
  'device-push-token',
  'demo-request',
];

const ACTIONS = ['find', 'findOne', 'create', 'update', 'delete'];
const RESTAURANT_EXTRA_ACTIONS = [
  'findMe',
  'findMeUsage',
  'connectStripe',
  'refreshStripeStatus',
  'setStripeCredentials',
  'receiverSwitchRestaurants',
  'receiverActiveRestaurant',
  'updateReceiverAsapSettings',
  'updateReceiverReceiptSettings',
  'receiverDaySessions',
  'startReceiverDay',
  'closeReceiverDay',
  'debugClearBookings',
  'debugClearCustomers',
  'debugClearAutoLayouts',
  'debugClearPOSOrders',
  'debugClearPOSOrderHistory',
  'debugClearMenu',
  'debugClearCustomerOrders',
];

const CUSTOMER_ORDER_EXTRA_ACTIONS = ['refundStripeOrder'];

const SHE_ANSWERS_ACTIONS = [
  'provision',
  'deprovision',
  'sync',
  'listConversations',
  'getConversation',
  'previewVoice',
  'availableNumber',
  'signedUrl',
  'getAgentConfig',
  'updateAgentConfig',
  'recordSunmiDiagnostic',
];

const API_KEY_ACTIONS = ['list', 'generate', 'revoke'];

const ASSISTANT_ACTIONS = [
  'chat',
  'parseOrderMessage',
  'listHistory',
  'saveHistory',
  'getHistory',
  'updateHistory',
  'deleteHistory',
];

const RECEIVER_LOGIN_ACTIONS = ['create'];
const POS_DEVICE_ACTIONS = ['approveEnrollment', 'listDevices', 'createDevice', 'revokeDevice', 'updateDeviceStatus', 'updateSlotSettings', 'updateAccess', 'printExpenses', 'trashDevice', 'restoreDevice'];

const POS_ACTIONS = [
  'currentDevice',
  'listDeviceCommands',
  'acknowledgeDeviceCommand',
  'signInStaff',
  'scanMenu',
  'bulkImportMenu',
  'getMenuOrder',
  'saveMenuOrder',
  'listOrders',
  'productionBoard',
  'updateProductionAllocationStatus',
  'createOrder',
  'getOrder',
  'getOrderTimeline',
  'updateOrderStatus',
  'sendToKitchen',
  'checkout',
  'voidOrder',
  'processPayment',
  'refundPayment',
  'openCashSession',
  'closeCashSession',
  'currentCashSession',
  'cashDrawer',
  'listExpenses',
  'createExpense',
  'updateExpense',
  'deleteExpense',
  'getImouConfig',
  'saveImouConfig',
  'listImouCameras',
  'selectImouCamera',
  'imouPreview',
  'imouPlayback',
  'setItemAvailability',
  'listDietaryTags',
  'createDietaryTag',
  'updateDietaryTag',
  'deleteDietaryTag',
  'listCoupons',
  'createCoupon',
  'updateCoupon',
  'deleteCoupon',
  'endOfDayReport',
  'shiftReport',
  'itemSalesReport',
  'getDaySession',
  'listDaySessions',
  'startDaySession',
  'closeDaySession',
  'reopenDaySession',
  'dailySummaryReport',
  'ensureOrderForBooking',
];

const PLATFORM_ADMIN_ACTIONS = [
  'adminListAgents',
  'adminGetAgent',
  'adminUpdatePrompt',
  'adminUpdateTools',
  'adminUpdateKnowledgeBase',
  'adminListPhoneNumbers',
  'adminAssignPhone',
  'adminListRestaurantAgents',
  'adminGetAgentSignedUrl',
  'adminListAgentDebugLogs',
  'adminClearAgentDebugLogs',
  'adminGetGlobalConfig',
  'adminUpdateGlobalConfig',
  'adminListSunmiDiagnostics',
  'adminClearSunmiDiagnostics',
  'adminListTwilioSmsDiagnostics',
  'adminClearTwilioSmsDiagnostics',
  'adminGetReadyTimeMessaging',
  'adminUpdateReadyTimeMessaging',
  'adminSendReadyTimeSmsTest',
  'adminOrderMonitor',
];

// Public customer traffic uses the curated /public and keyed /marketplace
// controllers. Raw collection reads would bypass their field allowlists.
const PUBLIC_READ_TYPES: string[] = [];
const LEGACY_PUBLIC_READ_TYPES = [
  'restaurant', 'opening-hour', 'area', 'table', 'custom-field',
  'booking-page-config', 'menu-item', 'menu-category',
];

const mcpTransports = new Map<string, SSEServerTransport>();

export default {
  register(/* { strapi }: { strapi: Core.Strapi } */) {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await callerIdentityActivatedAt(strapi);
    await configurePermissions(strapi);
    await seedDeliveryStreetRegistry(strapi);
    await fixImpasto48DeliveryPricing(strapi);
    await configureAltroCheImpastoDelivery(strapi);
    await backfillExistingRestaurantNtfyTopics(strapi);
    if (process.env.MIGRATE_BOOKING_ORDERS === 'true') {
      await migrateLegacyBookingOrders(strapi);
    }
    await seedDemoMenu(strapi);
    await backfillDemoMenuImages(strapi);
    registerMcpMiddleware(strapi);
    attachElevenLabsWsProxy(strapi);
    attachBookingsWs(strapi);
    attachSocketIO(strapi);
  },
};

async function backfillExistingRestaurantNtfyTopics(strapi: Core.Strapi) {
  if (process.env.NTFY_BACKFILL_EXISTING_RESTAURANTS !== 'true') return;

  if (!isNtfyConfigured()) {
    strapi.log.warn('[ntfy] existing restaurant topic backfill skipped: ntfy is not configured');
    return;
  }

  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const markerKey = 'ntfy_existing_restaurant_topics_v1';
  const marker = await pluginStore.get({ key: markerKey });
  if (marker) return;

  let page = 1;
  let count = 0;

  for (;;) {
    const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
      fields: ['documentId', 'name', 'slug'],
      pagination: { page, pageSize: 100 },
    });
    if (!restaurants?.length) break;

    for (const restaurant of restaurants) {
      await notifyRestaurantTopicReady(restaurant);
      count += 1;
    }
    page += 1;
  }

  await pluginStore.set({
    key: markerKey,
    value: { completedAt: new Date().toISOString(), count },
  });
  strapi.log.info(`[ntfy] existing restaurant topic backfill complete: ${count} restaurant(s)`);
}

async function fixImpasto48DeliveryPricing(strapi: Core.Strapi) {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const marker = await pluginStore.get({ key: 'impasto48_delivery_flat_fee_v1' });
  if (marker) return;

  const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
    filters: { slug: { $eq: 'impasto48' } },
    fields: ['documentId', 'slug', 'deliveryFlatFee', 'deliveryChargePerKm'],
    pagination: { pageSize: 1 },
  });
  const restaurant = restaurants?.[0];
  if (!restaurant) return;

  const flatFee = Number(restaurant.deliveryFlatFee ?? 0) || 0;
  const chargePerKm = Number(restaurant.deliveryChargePerKm ?? 0) || 0;
  if (flatFee <= 0 && chargePerKm > 0) {
    await (strapi as any).documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: {
        deliveryFlatFee: chargePerKm,
        deliveryChargePerKm: 0,
      },
    });
    strapi.log.info(`Impasto48 delivery pricing migrated to flat fee ${chargePerKm}.`);
  }

  await pluginStore.set({ key: 'impasto48_delivery_flat_fee_v1', value: true });
}

async function configureAltroCheImpastoDelivery(strapi: Core.Strapi) {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const markerKey = 'altro_che_impasto_delivery_limits_v3_ceil_distance';
  if (await pluginStore.get({ key: markerKey })) return;

  const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
    filters: { slug: { $eq: 'altrocheimpasto' } },
    fields: ['documentId', 'slug'],
    pagination: { pageSize: 1 },
  });
  const restaurant = restaurants?.[0];
  if (!restaurant) return;

  await (strapi as any).documents('api::restaurant.restaurant').update({
    documentId: restaurant.documentId,
    data: {
      deliveryMinimumFee: 4,
      deliveryMaxDistanceKm: 10,
      roundDeliveryFeeToNearestEuro: true,
      deliveryFeeRoundingMode: 'ceil_distance',
      deliveryDistanceMinimumOrders: [
        { maxKm: 3, minimumOrder: 12 },
        { maxKm: 3.5, minimumOrder: 18 },
        { maxKm: 5, minimumOrder: 20 },
        { maxKm: 5.5, minimumOrder: 30 },
        { maxKm: 7, minimumOrder: 50 },
        { maxKm: 10, minimumOrder: 70 },
      ],
    },
  });
  await pluginStore.set({ key: markerKey, value: true });
  strapi.log.info('Altro Che Impasto delivery limits and distance-based minimum orders configured.');
}

async function migrateLegacyBookingOrders(strapi: Core.Strapi) {
  const strapiInstance = strapi as any;
  const legacyBookings = await strapiInstance.documents('api::booking.booking').findMany({
    populate: { guest: true, restaurant: true, openingHour: true },
    pagination: { pageSize: 5000 },
  });

  let migrated = 0;
  for (const booking of (legacyBookings ?? []).filter((b: any) => b.source === 'collection' || b.metadata?.bookingKind === 'order')) {
    const marker = `legacy-booking:${booking.documentId}`;
    const existing = await strapiInstance.documents('api::customer-order.customer-order').findMany({
      filters: { internalId: { $eq: marker } },
      fields: ['documentId'],
      pagination: { pageSize: 1 },
    });

    const metadata = booking.metadata ?? {};
    const customerOrder = existing?.[0] ?? await strapiInstance.documents('api::customer-order.customer-order').create({
      data: {
        bookosId: booking.bookosId?.startsWith('public-') ? `order-${booking.bookosId}` : booking.bookosId,
        restaurant: booking.restaurant?.documentId,
        openingHour: booking.openingHour?.documentId ?? null,
        date: booking.date,
        time: booking.time,
        dateTime: booking.dateTime,
        endDateTime: booking.endDateTime,
        people: booking.people ?? 1,
        duration: booking.duration ?? 30,
        estimatedReadyMinutes: booking.estimatedReadyMinutes ?? null,
        status: booking.status,
        source: booking.source === 'collection' ? 'website' : booking.source,
        fulfillmentMethod: metadata.fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup',
        asap: metadata.asap === true,
        deliveryAddress: typeof metadata.deliveryAddress === 'string' ? metadata.deliveryAddress : null,
        deliveryLocation: typeof metadata.deliveryLocation === 'string' ? metadata.deliveryLocation : null,
        languageCode: booking.languageCode ?? null,
        comment: booking.comment ?? '',
        note: booking.note ?? '',
        noteAuthor: booking.noteAuthor ?? null,
        referrer: booking.referrer ?? null,
        metadata: {
          ...metadata,
          legacyBookingDocumentId: booking.documentId,
        },
        sendNotification: booking.sendNotification ?? true,
        seenByRestaurant: booking.seenByRestaurant ?? false,
        internalId: marker,
        activityAt: booking.activityAt ?? booking.updatedAt ?? new Date().toISOString(),
        guest: booking.guest
          ? {
              name: booking.guest.name ?? '',
              email: booking.guest.email ?? null,
              phone: booking.guest.phone ?? '',
              notificationSms: booking.guest.notificationSms ?? false,
              notificationEmail: booking.guest.notificationEmail ?? false,
            }
          : null,
      },
    });

    const items = await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').findMany({
      filters: { booking: { documentId: { $eq: booking.documentId } } },
      fields: ['documentId'],
      pagination: { pageSize: 1000 },
    });
    for (const item of items ?? []) {
      await strapiInstance.documents('api::booking-pre-order-item.booking-pre-order-item').update({
        documentId: item.documentId,
        data: { booking: null, customerOrder: customerOrder.documentId },
      });
    }

    await strapiInstance.documents('api::booking.booking').delete({ documentId: booking.documentId });
    migrated++;
  }

  if (migrated > 0) {
    strapi.log.info(`[migration] migrated ${migrated} legacy booking order(s) to customer-orders`);
  }
}

function attachSocketIO(strapi: Core.Strapi) {
  const httpServer = (strapi as any).server?.httpServer;
  if (!httpServer) {
    strapi.log.warn('Socket.IO: no httpServer found, skipping');
    return;
  }
  const allowedOrigins = getAllowedFrontendOrigins();
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST'],
    },
  });
  (strapi as any).io = io;
  strapi.log.info(`Socket.IO attached for origins: ${allowedOrigins.join(', ')}`);
}

function getAllowedFrontendOrigins(): string[] {
  const configured = [
    process.env.FRONTEND_URL,
    process.env.FRONTEND_URLS,
    process.env.CORS_ORIGINS,
  ]
    .filter(Boolean)
    .flatMap((value) => String(value).split(','))
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return Array.from(new Set([
    ...configured,
    'http://localhost:5173',
    'https://sheanswers.com',
    'https://www.sheanswers.com',
    'https://app.sheanswers.com',
  ]));
}

const DEFAULT_RECEIVER_ADMIN_EMAILS = ['paulo@gmail.com'];

function getReceiverAdminEmails(): string[] {
  return Array.from(new Set([
    ...DEFAULT_RECEIVER_ADMIN_EMAILS,
    process.env.RECEIVER_RESTAURANT_SWITCHER_EMAILS || '',
    process.env.PLATFORM_ADMIN_EMAILS || '',
    process.env.PLATFORM_ADMIN_EMAIL || '',
  ]
    .join(',')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)));
}

function isReceiverAdminEmail(email: string | null | undefined): boolean {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return !!normalized && getReceiverAdminEmails().includes(normalized);
}

function clientIpFromRequest(req: any): string | null {
  const forwardedFor = req.headers?.['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? null;
}

type ReceiverConnectionMeta = {
  restaurantDocumentId: string;
  restaurantName: string | null;
  restaurantSlug: string | null;
  deviceId: string | null;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  connectedAt: string;
  lastPongAt: string;
};

function attachBookingsWs(strapi: Core.Strapi) {
  const httpServer = (strapi as any).server?.httpServer;
  if (!httpServer) {
    strapi.log.warn('Bookings WS: no httpServer found, skipping');
    return;
  }

  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<WsClient, ReceiverConnectionMeta>();

  (strapi as any).getReceiverConnections = (restaurantDocumentIds?: string[]) => {
    const allowedRestaurants = restaurantDocumentIds?.length ? new Set(restaurantDocumentIds) : null;
    return Array.from(clients.entries())
      .filter(([client, meta]) =>
        client.readyState === WsClient.OPEN &&
        (!allowedRestaurants || allowedRestaurants.has(meta.restaurantDocumentId)),
      )
      .map(([, meta]) => ({
        ...meta,
        online: true,
      }));
  };

  const heartbeatInterval = setInterval(() => {
    for (const [client, meta] of clients.entries()) {
      if ((client as any).isAlive === false) {
        recordSunmiDiagnosticEvent({
          eventType: 'server_ws_heartbeat_timeout',
          ok: false,
          restaurant: {
            documentId: meta.restaurantDocumentId,
            name: meta.restaurantName,
            slug: meta.restaurantSlug,
          },
          deviceId: meta.deviceId,
          deviceName: meta.deviceName,
          platform: meta.platform,
          appVersion: meta.appVersion,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          message: 'Sunmi WebSocket heartbeat timed out; connection terminated.',
          details: { connectedAt: meta.connectedAt, lastPongAt: meta.lastPongAt },
        });
        clients.delete(client);
        client.terminate();
        continue;
      }

      (client as any).isAlive = false;
      try {
        client.ping();
      } catch {
        clients.delete(client);
        client.terminate();
      }
    }
  }, 30_000);
  heartbeatInterval.unref?.();

  (strapi as any).broadcastReceiverEvent = (
    restaurantDocumentId: string,
    payload: Record<string, unknown>,
  ) => {
    const message = JSON.stringify(payload);
    let sentCount = 0;
    for (const [client, meta] of clients.entries()) {
      if (meta.restaurantDocumentId !== restaurantDocumentId) continue;
      if (client.readyState !== WsClient.OPEN) continue;
      sentCount += 1;
      recordSunmiDiagnosticEvent({
        eventType: 'server_ws_dispatch',
        ok: true,
        restaurant: {
          documentId: meta.restaurantDocumentId,
          name: meta.restaurantName,
          slug: meta.restaurantSlug,
        },
        deviceId: meta.deviceId,
        deviceName: meta.deviceName,
        platform: meta.platform,
        appVersion: meta.appVersion,
        orderDocumentId: typeof payload.bookingDocumentId === 'string' ? payload.bookingDocumentId : null,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        message: `WebSocket event sent to ${meta.deviceName ?? meta.deviceId ?? 'unknown device'}.`,
        details: { payloadType: payload.type, sentAt: new Date().toISOString() },
      });
      client.send(message, (err) => {
        if (!err) return;
        recordSunmiDiagnosticEvent({
          eventType: 'server_ws_dispatch_failed',
          ok: false,
          restaurant: {
            documentId: meta.restaurantDocumentId,
            name: meta.restaurantName,
            slug: meta.restaurantSlug,
          },
          deviceId: meta.deviceId,
          deviceName: meta.deviceName,
          platform: meta.platform,
          appVersion: meta.appVersion,
          orderDocumentId: typeof payload.bookingDocumentId === 'string' ? payload.bookingDocumentId : null,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          message: err.message,
          details: { payloadType: payload.type },
        });
        clients.delete(client);
        client.terminate();
      });
    }

    if (sentCount === 0) {
      recordSunmiDiagnosticEvent({
        eventType: 'server_ws_no_connected_device',
        ok: false,
        restaurant: { documentId: restaurantDocumentId },
        orderDocumentId: typeof payload.bookingDocumentId === 'string' ? payload.bookingDocumentId : null,
        message: 'No connected Sunmi WebSocket clients for this restaurant.',
        details: { payloadType: payload.type },
      });
    }
  };

  httpServer.on('upgrade', async (req: any, socket: any, head: any) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/api/bookings/ws') return;

      const token = url.searchParams.get('token');
      const deviceId = url.searchParams.get('deviceId');
      const deviceName = url.searchParams.get('deviceName');
      const platform = url.searchParams.get('platform');
      const appVersion = url.searchParams.get('appVersion');
      const requestedRestaurantDocumentId = url.searchParams.get('restaurantDocumentId')?.trim() || '';
      const ipAddress = clientIpFromRequest(req);
      const userAgent = typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : null;
      if (!token) {
        socket.destroy();
        return;
      }

    try {
      const jwtService = (strapi as any).plugin('users-permissions').service('jwt');
      const payload = await jwtService.verify(token);
      const userId = payload.id;
      const user = await (strapi as any).db
        .query('plugin::users-permissions.user')
        .findOne({ where: { id: userId }, select: ['email'] });
      const filters = requestedRestaurantDocumentId
        ? isReceiverAdminEmail(user?.email)
          ? { documentId: { $eq: requestedRestaurantDocumentId } }
          : {
              documentId: { $eq: requestedRestaurantDocumentId },
              user: { id: { $eq: userId } },
            }
        : { user: { id: { $eq: userId } } };

      const restaurants = await (strapi as any)
          .documents('api::restaurant.restaurant')
          .findMany({
          filters,
          fields: ['documentId', 'name', 'slug'],
          pagination: { pageSize: 1 },
        });
      const restaurant = restaurants?.[0];
      if (!restaurant?.documentId) {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        for (const [existingClient, existingMeta] of clients.entries()) {
          const isSameDevice =
            deviceId &&
            existingMeta.deviceId === deviceId &&
            existingMeta.restaurantDocumentId === restaurant.documentId;
          if (!isSameDevice) continue;

          recordSunmiDiagnosticEvent({
            eventType: 'server_ws_replaced_duplicate_device_connection',
            ok: null,
            restaurant,
            deviceId: existingMeta.deviceId,
            deviceName: existingMeta.deviceName,
            platform: existingMeta.platform,
            appVersion: existingMeta.appVersion,
            ipAddress: existingMeta.ipAddress,
            userAgent: existingMeta.userAgent,
            message: 'Older Sunmi WebSocket connection replaced by a newer connection for the same device.',
            details: { connectedAt: existingMeta.connectedAt, lastPongAt: existingMeta.lastPongAt },
          });
          clients.delete(existingClient);
          existingClient.terminate();
        }

        const nowIso = new Date().toISOString();
        (clientWs as any).isAlive = true;
        clients.set(clientWs, {
          restaurantDocumentId: restaurant.documentId,
          restaurantName: restaurant.name ?? null,
          restaurantSlug: restaurant.slug ?? null,
          deviceId,
          deviceName,
          platform,
          appVersion,
          ipAddress,
          userAgent,
          connectedAt: nowIso,
          lastPongAt: nowIso,
        });

        recordSunmiDiagnosticEvent({
          eventType: 'server_ws_connected',
          ok: true,
          restaurant,
          deviceId,
          deviceName,
          platform,
          appVersion,
          ipAddress,
          userAgent,
          message: 'Sunmi WebSocket connected.',
        });

        clientWs.send(
          JSON.stringify({
            type: 'ready',
            restaurantDocumentId: restaurant.documentId,
          }),
        );

        clientWs.on('close', () => {
          const meta = clients.get(clientWs);
          recordSunmiDiagnosticEvent({
            eventType: 'server_ws_disconnected',
            ok: null,
            restaurant: meta
              ? {
                  documentId: meta.restaurantDocumentId,
                  name: meta.restaurantName,
                  slug: meta.restaurantSlug,
                }
              : restaurant,
            deviceId: meta?.deviceId ?? deviceId,
            deviceName: meta?.deviceName ?? deviceName,
            platform: meta?.platform ?? platform,
            appVersion: meta?.appVersion ?? appVersion,
            ipAddress: meta?.ipAddress ?? ipAddress,
            userAgent: meta?.userAgent ?? userAgent,
            message: 'Sunmi WebSocket disconnected.',
          });
          clients.delete(clientWs);
        });

        clientWs.on('pong', () => {
          (clientWs as any).isAlive = true;
          const meta = clients.get(clientWs);
          if (meta) meta.lastPongAt = new Date().toISOString();
        });

        clientWs.on('error', () => {
          const meta = clients.get(clientWs);
          recordSunmiDiagnosticEvent({
            eventType: 'server_ws_error',
            ok: false,
            restaurant: meta
              ? {
                  documentId: meta.restaurantDocumentId,
                  name: meta.restaurantName,
                  slug: meta.restaurantSlug,
                }
              : restaurant,
            deviceId: meta?.deviceId ?? deviceId,
            deviceName: meta?.deviceName ?? deviceName,
            platform: meta?.platform ?? platform,
            appVersion: meta?.appVersion ?? appVersion,
            ipAddress: meta?.ipAddress ?? ipAddress,
            userAgent: meta?.userAgent ?? userAgent,
            message: 'Sunmi WebSocket error.',
          });
          clients.delete(clientWs);
          clientWs.close();
        });
      });
    } catch (err: any) {
      strapi.log.error('Bookings WS auth error:', err?.message);
      socket.destroy();
    }
  });

  strapi.log.info('Bookings WebSocket attached at /api/bookings/ws');
}

function attachElevenLabsWsProxy(strapi: Core.Strapi) {
  const httpServer = (strapi as any).server?.httpServer;
  if (!httpServer) {
    strapi.log.warn('WS proxy: no httpServer found, skipping');
    return;
  }

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req: any, socket: any, head: any) => {
    const url = new URL(req.url, 'http://localhost');

    // /api/she-answers/ws?token=JWT  — regular user
    const isUserProxy = url.pathname === '/api/she-answers/ws';
    // /api/she-answers/admin/ws/:agentId?token=JWT  — platform admin
    const adminMatch = url.pathname.match(/^\/api\/she-answers\/admin\/ws\/(.+)$/);

    if (!isUserProxy && !adminMatch) return;

    const token = url.searchParams.get('token');
    if (!token) { socket.destroy(); return; }

    try {
      const jwtService = (strapi as any).plugin('users-permissions').service('jwt');
      const payload = await jwtService.verify(token);
      const userId = payload.id;

      let agentId: string;

      if (adminMatch) {
        const user = await (strapi as any).db
          .query('plugin::users-permissions.user')
          .findOne({ where: { id: userId }, select: ['email'] });
        const allowedEmail = process.env.PLATFORM_ADMIN_EMAIL;
        if (!allowedEmail || user?.email !== allowedEmail) { socket.destroy(); return; }
        agentId = adminMatch[1];
      } else {
        const restaurants = await (strapi as any)
          .documents('api::restaurant.restaurant')
          .findMany({ filters: { user: { id: { $eq: userId } } }, fields: ['elevenlabsAgentId'] });
        const restaurant = restaurants?.[0];
        if (!restaurant?.elevenlabsAgentId) { socket.destroy(); return; }
        agentId = restaurant.elevenlabsAgentId;
      }

      const signedUrl = await el.getConversationSignedUrl(agentId);

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        const elWs = new WsClient(signedUrl);

        elWs.on('open', () => {
          clientWs.on('message', (data, isBinary) => {
            if (elWs.readyState === WsClient.OPEN) elWs.send(data, { binary: isBinary });
          });
          elWs.on('message', (data, isBinary) => {
            if (clientWs.readyState === WsClient.OPEN) clientWs.send(data, { binary: isBinary });
          });
        });

        clientWs.on('close', () => elWs.close());
        elWs.on('close', () => { if (clientWs.readyState === WsClient.OPEN) clientWs.close(); });
        clientWs.on('error', () => elWs.close());
        elWs.on('error', (err) => {
          strapi.log.error('ElevenLabs WS error:', err.message);
          if (clientWs.readyState === WsClient.OPEN) clientWs.close();
        });
      });
    } catch (err: any) {
      strapi.log.error('WS proxy auth error:', err?.message);
      socket.destroy();
    }
  });

  strapi.log.info('ElevenLabs WebSocket proxy attached');
}

function registerMcpMiddleware(strapi: Core.Strapi) {
  const app = (strapi as any).server.app;

  app.use(async (ctx: any, next: any) => {
    // SSE connection — Claude connects here
    if (ctx.path === '/mcp/sse' && ctx.method === 'GET') {
      ctx.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      ctx.status = 200;
      ctx.respond = false;

      const transport = new SSEServerTransport('/mcp/messages', ctx.res);
      const server = createMcpServer(strapi);
      await server.connect(transport);

      mcpTransports.set(transport.sessionId, transport);
      ctx.req.on('close', () => mcpTransports.delete(transport.sessionId));
      ctx.req.on('error', () => mcpTransports.delete(transport.sessionId));
      return;
    }

    // Message endpoint — Claude posts tool calls here
    if (ctx.path === '/mcp/messages' && ctx.method === 'POST') {
      const sessionId = ctx.query.sessionId as string;
      const transport = mcpTransports.get(sessionId);
      if (transport) {
        await transport.handlePostMessage(ctx.req, ctx.res, ctx.request.body);
        ctx.respond = false;
      } else {
        ctx.status = 404;
        ctx.body = { error: 'MCP session not found' };
      }
      return;
    }

    await next();
  });

  strapi.log.info('MCP server registered at /mcp/sse');
}

async function configurePermissions(strapi: Core.Strapi) {
  const pluginStore = strapi.store({
    type: 'plugin',
    name: 'users-permissions',
  });

  // Reconcile permissions on every startup. The writes below are idempotent,
  // and an early-return version marker would leave newly added custom actions
  // forbidden in databases that were bootstrapped by an older deployment.
  strapi.log.info('Reconciling API permissions...');

  const permissionQuery = strapi.query('plugin::users-permissions.permission');
  const roleQuery = strapi.query('plugin::users-permissions.role');

  const authenticatedRole = await roleQuery.findOne({ where: { type: 'authenticated' } });
  const publicRole = await roleQuery.findOne({ where: { type: 'public' } });

  if (authenticatedRole) {
    for (const ct of CONTENT_TYPES) {
      for (const action of ACTIONS) {
        const actionStr = `api::${ct}.${ct}.${action}`;
        const existing = await permissionQuery.findOne({
          where: { action: actionStr, role: authenticatedRole.id },
        });
        if (!existing) {
          await permissionQuery.create({
            data: { action: actionStr, role: authenticatedRole.id },
          });
        }
      }
    }
    // Grant extra custom actions on restaurant
    for (const action of RESTAURANT_EXTRA_ACTIONS) {
      const actionStr = `api::restaurant.restaurant.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    for (const action of CUSTOMER_ORDER_EXTRA_ACTIONS) {
      const actionStr = `api::customer-order.customer-order.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant SheAnswers custom controller actions
    for (const action of SHE_ANSWERS_ACTIONS) {
      const actionStr = `api::she-answers.she-answers.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant API Key custom actions
    for (const action of API_KEY_ACTIONS) {
      const actionStr = `api::api-key.api-key.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant receiver QR login code generation to authenticated web users.
    for (const action of RECEIVER_LOGIN_ACTIONS) {
      const actionStr = `api::receiver-login.receiver-login.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    for (const action of POS_DEVICE_ACTIONS) {
      const actionStr = `api::pos-device.pos-device.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({ data: { action: actionStr, role: authenticatedRole.id } });
      }
    }

    // Grant assistant custom controller actions
    for (const action of ASSISTANT_ACTIONS) {
      const actionStr = `api::assistant.assistant.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    for (const action of ['sync', 'endDay', 'printer', 'print', 'jobs', 'availability', 'transition']) {
      const actionStr = `api::order-receiver.order-receiver.${action}`;
      if (!await permissionQuery.findOne({ where: { action: actionStr, role: authenticatedRole.id } })) {
        await permissionQuery.create({ data: { action: actionStr, role: authenticatedRole.id } });
      }
    }

    // Grant POS custom controller actions
    for (const action of POS_ACTIONS) {
      const actionStr = `api::pos.pos.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant Platform Admin actions
    for (const action of PLATFORM_ADMIN_ACTIONS) {
      const actionStr = `api::she-answers.she-answers.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    strapi.log.info('Authenticated role: full CRUD granted on all content types.');
  }

  if (publicRole) {
    for (const ct of LEGACY_PUBLIC_READ_TYPES) {
      for (const action of ['find', 'findOne']) {
        const actionStr = `api::${ct}.${ct}.${action}`;
        const existing = await permissionQuery.findOne({ where: { action: actionStr, role: publicRole.id } });
        if (existing) await permissionQuery.delete({ where: { id: existing.id } });
      }
    }
    for (const ct of PUBLIC_READ_TYPES) {
      for (const action of ['find', 'findOne']) {
        const actionStr = `api::${ct}.${ct}.${action}`;
        const existing = await permissionQuery.findOne({
          where: { action: actionStr, role: publicRole.id },
        });
        if (!existing) {
          await permissionQuery.create({
            data: { action: actionStr, role: publicRole.id },
          });
        }
      }
    }
    strapi.log.info('Public role: read-only granted on public content types.');
  }

  // Enable user registration (default is disabled in Strapi 5)
  const advancedSettings = (await pluginStore.get({ key: 'advanced' }) ?? {}) as Record<string, unknown>;
  await pluginStore.set({
    key: 'advanced',
    value: { ...advancedSettings, allow_register: true },
  });
  strapi.log.info('User registration enabled.');

  // Grant user update actions (updateMe custom route + built-in update)
  const userActions = [
    'plugin::users-permissions.user.updateMe',
    'plugin::users-permissions.user.update',
  ];
  if (authenticatedRole) {
    for (const action of userActions) {
      const existing = await permissionQuery.findOne({
        where: { action, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({ data: { action, role: authenticatedRole.id } });
      }
    }
  }

  // Grant upload plugin access to authenticated users
  if (authenticatedRole) {
    for (const action of ['upload', 'find', 'findOne', 'destroy']) {
      const actionStr = `plugin::upload.content-api.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({ data: { action: actionStr, role: authenticatedRole.id } });
      }
    }
  }

  await pluginStore.set({ key: 'permissions_v51', value: true });
  strapi.log.info('Permission bootstrap complete.');
}

// ── Demo menu seed ────────────────────────────────────────────────────────────

const DEMO_MENU_IMAGES = {
  categories: {
    Starters: '/demo-menu/category-starters.svg',
    Mains: '/demo-menu/category-mains.svg',
    Desserts: '/demo-menu/category-desserts.svg',
    Drinks: '/demo-menu/category-drinks.svg',
  },
  itemsByCategory: {
    Starters: '/demo-menu/item-starter.svg',
    Mains: '/demo-menu/item-main.svg',
    Desserts: '/demo-menu/item-dessert.svg',
    Drinks: '/demo-menu/item-drink.svg',
  },
} as const;

async function seedDemoMenu(strapi: Core.Strapi) {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const marker = await pluginStore.get({ key: 'demo_menu_v1' });
  if (marker) return;

  // Find the first restaurant that has no menu categories
  const restaurants = await (strapi as any).documents('api::restaurant.restaurant').findMany({
    populate: { menuCategories: { fields: ['id'] } },
  });

  const target = restaurants.find((r: any) => (r.menuCategories ?? []).length === 0);
  if (!target) return;

  strapi.log.info(`Seeding demo menu for restaurant: ${target.name}`);

  const CATEGORIES = [
    { name: 'Starters',  description: 'Appetisers and small plates', sortOrder: 1, imageUrl: DEMO_MENU_IMAGES.categories.Starters },
    { name: 'Mains',     description: 'Main courses',                sortOrder: 2, imageUrl: DEMO_MENU_IMAGES.categories.Mains },
    { name: 'Desserts',  description: 'Sweet endings',               sortOrder: 3, imageUrl: DEMO_MENU_IMAGES.categories.Desserts },
    { name: 'Drinks',    description: 'Beverages',                   sortOrder: 4, imageUrl: DEMO_MENU_IMAGES.categories.Drinks },
  ];

  const ITEMS: Record<string, { name: string; description: string; basePrice: number; taxClass: string; prepStation: string; sortOrder: number }[]> = {
    Starters: [
      { name: 'Bruschetta',         description: 'Toasted bread with tomato & basil',    basePrice: 7.50,  taxClass: 'standard', prepStation: 'kitchen', sortOrder: 1 },
      { name: 'Burrata',            description: 'Fresh burrata with truffle oil',        basePrice: 12.00, taxClass: 'standard', prepStation: 'cold',    sortOrder: 2 },
      { name: 'Calamari Fritti',    description: 'Crispy fried squid with aioli',         basePrice: 11.00, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 3 },
      { name: 'Soup of the Day',    description: 'Ask your server for today\'s soup',     basePrice: 8.50,  taxClass: 'standard', prepStation: 'kitchen', sortOrder: 4 },
    ],
    Mains: [
      { name: 'Grilled Salmon',     description: '200g salmon fillet with seasonal veg',  basePrice: 22.00, taxClass: 'standard', prepStation: 'grill',   sortOrder: 1 },
      { name: 'Beef Tenderloin',    description: '250g tenderloin, sauce béarnaise',       basePrice: 32.00, taxClass: 'standard', prepStation: 'grill',   sortOrder: 2 },
      { name: 'Pasta Carbonara',    description: 'Egg yolk, guanciale, pecorino',          basePrice: 16.00, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 3 },
      { name: 'Margherita Pizza',   description: 'San Marzano tomato, fior di latte',      basePrice: 14.50, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 4 },
      { name: 'Chicken Supreme',    description: 'Free-range chicken, truffle jus',        basePrice: 19.00, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 5 },
      { name: 'Vegetarian Risotto', description: 'Seasonal vegetables, parmesan',         basePrice: 15.50, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 6 },
    ],
    Desserts: [
      { name: 'Tiramisu',           description: 'Classic Italian mascarpone dessert',    basePrice: 8.00,  taxClass: 'standard', prepStation: 'cold',    sortOrder: 1 },
      { name: 'Crème Brûlée',       description: 'Vanilla custard with caramel crust',    basePrice: 8.50,  taxClass: 'standard', prepStation: 'cold',    sortOrder: 2 },
      { name: 'Chocolate Fondant',  description: 'Warm dark chocolate, vanilla ice cream', basePrice: 9.00, taxClass: 'standard', prepStation: 'kitchen', sortOrder: 3 },
    ],
    Drinks: [
      { name: 'House Red Wine',     description: '175ml glass',                           basePrice: 7.00,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 1 },
      { name: 'House White Wine',   description: '175ml glass',                           basePrice: 7.00,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 2 },
      { name: 'Sparkling Water',    description: '750ml bottle',                          basePrice: 4.00,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 3 },
      { name: 'Still Water',        description: '750ml bottle',                          basePrice: 3.50,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 4 },
      { name: 'Espresso',           description: 'Single or double',                      basePrice: 3.00,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 5 },
      { name: 'Craft Beer',         description: '330ml — ask for today\'s selection',    basePrice: 6.50,  taxClass: 'standard', prepStation: 'bar',     sortOrder: 6 },
    ],
  };

  const bId = () => `seed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  for (const cat of CATEGORIES) {
    const category = await (strapi as any).documents('api::menu-category.menu-category').create({
      data: { ...cat, bookosId: bId(), restaurant: target.documentId },
    });
    for (const item of ITEMS[cat.name] ?? []) {
      await (strapi as any).documents('api::menu-item.menu-item').create({
        data: {
          ...item,
          bookosId: bId(),
          imageUrl: DEMO_MENU_IMAGES.itemsByCategory[cat.name as keyof typeof DEMO_MENU_IMAGES.itemsByCategory],
          isAvailable: true,
          stockTracking: false,
          category: category.documentId,
          restaurant: target.documentId,
        },
      });
    }
  }

  await pluginStore.set({ key: 'demo_menu_v1', value: true });
  strapi.log.info('Demo menu seeded successfully.');
}

async function backfillDemoMenuImages(strapi: Core.Strapi) {
  const pluginStore = strapi.store({ type: 'plugin', name: 'users-permissions' });
  const marker = await pluginStore.get({ key: 'demo_menu_images_v1' });
  if (marker) return;

  const isSeededDemoRecord = (record: any) => String(record?.bookosId ?? '').startsWith('seed-');
  const hasNoImage = (record: any) => !String(record?.imageUrl ?? '').trim();
  let updated = 0;

  const categories = await (strapi as any).documents('api::menu-category.menu-category').findMany({
    fields: ['documentId', 'bookosId', 'name', 'imageUrl'],
    pagination: { pageSize: 1000 },
  });

  for (const category of categories ?? []) {
    const imageUrl = DEMO_MENU_IMAGES.categories[category.name as keyof typeof DEMO_MENU_IMAGES.categories];
    if (!imageUrl || !isSeededDemoRecord(category) || !hasNoImage(category)) continue;

    await (strapi as any).documents('api::menu-category.menu-category').update({
      documentId: category.documentId,
      data: { imageUrl },
    });
    updated += 1;
  }

  const items = await (strapi as any).documents('api::menu-item.menu-item').findMany({
    fields: ['documentId', 'bookosId', 'imageUrl'],
    populate: { category: { fields: ['name'] } },
    pagination: { pageSize: 1000 },
  });

  for (const item of items ?? []) {
    const categoryName = item.category?.name as keyof typeof DEMO_MENU_IMAGES.itemsByCategory;
    const imageUrl = DEMO_MENU_IMAGES.itemsByCategory[categoryName];
    if (!imageUrl || !isSeededDemoRecord(item) || !hasNoImage(item)) continue;

    await (strapi as any).documents('api::menu-item.menu-item').update({
      documentId: item.documentId,
      data: { imageUrl },
    });
    updated += 1;
  }

  await pluginStore.set({ key: 'demo_menu_images_v1', value: true });
  if (updated > 0) strapi.log.info(`Demo menu SVG images backfilled for ${updated} records.`);
}
