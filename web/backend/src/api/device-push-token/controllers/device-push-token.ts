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

export default factories.createCoreController(
  'api::device-push-token.device-push-token' as any,
  ({ strapi }) => ({
    async create(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();

      const body = (ctx.request.body?.data ?? ctx.request.body) as Record<string, unknown>;
      const token = body.token as string | undefined;
      const platform = body.platform as 'ios' | 'android' | undefined;
      const deviceName = (body.deviceName as string | undefined) ?? '';
      const deviceId = (body.deviceId as string | undefined) ?? null;
      const appVersion = (body.appVersion as string | undefined) ?? null;
      const nativeToken = (body.nativeToken as string | undefined) ?? null;
      const nativeTokenType = (body.nativeTokenType as string | undefined) ?? null;
      const requestedRestaurantDocumentId = typeof body.restaurantDocumentId === 'string'
        ? body.restaurantDocumentId.trim()
        : '';

      if (!token || !platform) {
        return ctx.badRequest('token and platform are required');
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
      const existing = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findMany({ filters: { token: { $eq: token } }, fields: ['documentId'] });

      const data = {
        token,
        platform,
        deviceName,
        deviceId,
        appVersion,
        nativeToken,
        nativeTokenType,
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
        message: nativeToken
          ? 'Sunmi device registered Expo and native push tokens.'
          : 'Sunmi device registered an Expo push token.',
        details: { nativeTokenType, hasNativeToken: Boolean(nativeToken) },
      });

      ctx.status = 201;
      return { data: { documentId: saved.documentId, token: saved.token } };
    },

    async find(ctx: any) {
      const user = ctx.state.user;
      if (!user) return ctx.unauthorized();
      const items = await (strapi as any)
        .documents('api::device-push-token.device-push-token')
        .findMany({ filters: { user: { id: { $eq: user.id } } } });
      return { data: items };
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
