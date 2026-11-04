import { factories } from '@strapi/strapi';
import { recordSunmiDiagnosticEvent } from '../../../services/sunmiDiagnostics';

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

function isReceiverAdmin(user: any): boolean {
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  return !!email && getReceiverAdminEmails().includes(email);
}

function deviceConnectionKey(input: {
  restaurantDocumentId?: string | null;
  deviceId?: string | null;
  deviceName?: string | null;
}): string {
  const restaurant = input.restaurantDocumentId ?? 'unknown-restaurant';
  const device = input.deviceId || input.deviceName || 'unknown-device';
  return `${restaurant}:${device}`;
}

export default factories.createCoreController(
  'api::device-push-token.device-push-token' as any,
  ({ strapi }) => ({
    async create(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();

      const body = (ctx.request.body?.data ?? ctx.request.body) as Record<string, unknown>;
      const token = typeof body.token === 'string' && body.token.trim() ? body.token.trim() : null;
      const platform = body.platform as 'ios' | 'android' | undefined;
      const deviceName = (body.deviceName as string | undefined) ?? '';
      const deviceId = (body.deviceId as string | undefined) ?? null;
      const appVersion = (body.appVersion as string | undefined) ?? null;
      const nativeToken = (body.nativeToken as string | undefined) ?? null;
      const nativeTokenType = (body.nativeTokenType as string | undefined) ?? null;
      const requestedRestaurantDocumentId = typeof body.restaurantDocumentId === 'string'
        ? body.restaurantDocumentId.trim()
        : '';

      if ((!token && !nativeToken) || !platform) {
        return ctx.badRequest('an Expo or native push token and platform are required');
      }

      const filters = requestedRestaurantDocumentId
        ? isReceiverAdmin(user)
          ? { documentId: { $eq: requestedRestaurantDocumentId } }
          : {
              documentId: { $eq: requestedRestaurantDocumentId },
              user: { id: { $eq: user.id } },
            }
        : { user: { id: { $eq: user.id } } };

      const restaurants = await (strapi as any)
        .documents('api::restaurant.restaurant')
        .findMany({ filters, fields: ['documentId', 'name', 'slug'], pagination: { pageSize: 1 } });
      const restaurant = restaurants?.[0];
      if (!restaurant) {
        return requestedRestaurantDocumentId
          ? ctx.forbidden('You cannot register this device for the selected restaurant.')
          : ctx.badRequest('User has no restaurant');
      }

      // Upsert: if a row already exists for this token, update it; else create
      let existing = token
        ? await (strapi as any)
            .documents('api::device-push-token.device-push-token')
            .findMany({ filters: { token: { $eq: token } }, fields: ['documentId', 'token', 'nativeToken', 'nativeTokenType'] })
        : [];
      if (!existing?.[0] && deviceId) {
        existing = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .findMany({
            filters: {
              restaurant: { documentId: { $eq: restaurant.documentId } },
              deviceId: { $eq: deviceId },
            },
            fields: ['documentId', 'token', 'nativeToken', 'nativeTokenType'],
            sort: ['lastSeenAt:desc'],
            pagination: { pageSize: 1 },
          });
      }

      const data = {
        token: token ?? existing?.[0]?.token ?? null,
        platform,
        deviceName,
        deviceId,
        appVersion,
        nativeToken: nativeToken ?? existing?.[0]?.nativeToken ?? null,
        nativeTokenType: nativeTokenType ?? existing?.[0]?.nativeTokenType ?? null,
        lastSeenAt: new Date().toISOString(),
        restaurant: restaurant.documentId,
        user: user.id,
      };

      let saved;
      if (existing?.[0]) {
        saved = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .update({ documentId: existing[0].documentId, data });
      } else {
        saved = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .create({ data });
      }

      if (deviceId && saved?.documentId) {
        const staleDeviceRows = await (strapi as any)
          .documents('api::device-push-token.device-push-token')
          .findMany({
            filters: {
              restaurant: { documentId: { $eq: restaurant.documentId } },
              deviceId: { $eq: deviceId },
              documentId: { $ne: saved.documentId },
            },
            fields: ['documentId'],
          });

        for (const staleRow of staleDeviceRows ?? []) {
          try {
            await (strapi as any)
              .documents('api::device-push-token.device-push-token')
              .delete({ documentId: staleRow.documentId });
            recordSunmiDiagnosticEvent({
              eventType: 'server_push_token_deleted',
              ok: null,
              restaurant,
              deviceId,
              deviceName,
              platform,
              appVersion,
              pushTokenDocumentId: staleRow.documentId,
              ipAddress: ctx.ip ?? null,
              userAgent: ctx.get?.('user-agent') ?? null,
              message: 'Deleted older push token row for this Sunmi device after fresh registration.',
              details: { reason: 'DUPLICATE_DEVICE_REGISTRATION', replacementPushTokenDocumentId: saved.documentId },
            });
          } catch (deleteErr: any) {
            recordSunmiDiagnosticEvent({
              eventType: 'server_push_token_delete_failed',
              ok: false,
              restaurant,
              deviceId,
              deviceName,
              platform,
              appVersion,
              pushTokenDocumentId: staleRow.documentId,
              ipAddress: ctx.ip ?? null,
              userAgent: ctx.get?.('user-agent') ?? null,
              message: deleteErr?.message ?? String(deleteErr),
              details: { reason: 'DUPLICATE_DEVICE_REGISTRATION', replacementPushTokenDocumentId: saved.documentId },
            });
          }
        }
      }

      recordSunmiDiagnosticEvent({
        eventType: 'client_push_token_registered',
        ok: true,
        restaurant,
        deviceId,
        deviceName,
        platform,
        appVersion,
        pushTokenDocumentId: saved.documentId,
        ipAddress: ctx.ip ?? null,
        userAgent: ctx.get?.('user-agent') ?? null,
        message: nativeToken && token
          ? 'Sunmi device registered Expo and native push tokens.'
          : nativeToken
            ? 'Sunmi device registered a native push token without an Expo token.'
            : 'Sunmi device registered an Expo push token.',
        details: { nativeTokenType, hasExpoToken: Boolean(token), hasNativeToken: Boolean(nativeToken) },
      });

      ctx.status = 201;
      return { data: { documentId: saved.documentId, token: saved.token } };
    },

    async find(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();

      const items = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findMany({
          filters: { user: { id: { $eq: user.id } } },
          fields: [
            'documentId',
            'platform',
            'deviceName',
            'deviceId',
            'appVersion',
            'nativeTokenType',
            'lastSeenAt',
            'createdAt',
            'updatedAt',
          ],
          populate: { restaurant: { fields: ['documentId', 'name', 'slug'] } },
          sort: ['lastSeenAt:desc'],
          pagination: { pageSize: 1000 },
        });

      const restaurantIds = Array.from(new Set(
        (items ?? [])
          .map((item: any) => item.restaurant?.documentId)
          .filter(Boolean),
      ));
      const getReceiverConnections = (strapi as any).getReceiverConnections;
      const liveConnections = typeof getReceiverConnections === 'function'
        ? getReceiverConnections(restaurantIds)
        : [];
      const liveByDevice = new Map(
        liveConnections.map((connection: any) => [
          deviceConnectionKey({
            restaurantDocumentId: connection.restaurantDocumentId,
            deviceId: connection.deviceId,
            deviceName: connection.deviceName,
          }),
          connection,
        ]),
      );

      const devices = (items ?? []).map((item: any) => {
        const restaurantDocumentId = item.restaurant?.documentId ?? null;
        const live = liveByDevice.get(deviceConnectionKey({
          restaurantDocumentId,
          deviceId: item.deviceId,
          deviceName: item.deviceName,
        })) as any;
        return {
          documentId: item.documentId,
          platform: item.platform ?? null,
          deviceName: item.deviceName ?? null,
          deviceId: item.deviceId ?? null,
          appVersion: item.appVersion ?? null,
          nativeTokenType: item.nativeTokenType ?? null,
          lastSeenAt: item.lastSeenAt ?? null,
          registeredAt: item.createdAt ?? null,
          updatedAt: item.updatedAt ?? null,
          restaurant: item.restaurant
            ? {
                documentId: item.restaurant.documentId,
                name: item.restaurant.name ?? null,
                slug: item.restaurant.slug ?? null,
              }
            : null,
          connection: live
            ? {
                online: true,
                connectedAt: live.connectedAt,
                lastPongAt: live.lastPongAt,
                ipAddress: live.ipAddress,
                userAgent: live.userAgent,
                appVersion: live.appVersion ?? item.appVersion ?? null,
                platform: live.platform ?? item.platform ?? null,
              }
            : {
                online: false,
                connectedAt: null,
                lastPongAt: null,
                ipAddress: null,
                userAgent: null,
                appVersion: item.appVersion ?? null,
                platform: item.platform ?? null,
              },
        };
      });

      return {
        data: {
          summary: {
            total: devices.length,
            online: devices.filter((device: any) => device.connection.online).length,
            offline: devices.filter((device: any) => !device.connection.online).length,
          },
          devices,
        },
      };
    },

    async delete(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();
      const { id: documentId } = ctx.params;
      const found = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findOne({ documentId, populate: { user: { fields: ['id'] } } });
      if (!found) return ctx.notFound();
      if (found.user?.id !== user.id) return ctx.forbidden();
      await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .delete({ documentId });
      return { data: { documentId } };
    },
  }),
);
