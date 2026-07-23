import { Expo, type ExpoPushMessage } from 'expo-server-sdk'
import { sendSms } from '../../../../services/twilio'
import { recordSunmiDiagnosticEvent } from '../../../../services/sunmiDiagnostics'
import { isFcmConfigured, sendFcmDataMessage } from '../../../../services/fcm'
import { createSunmiDeliveryId, createSunmiDeliverySecret } from '../../../../services/sunmiDelivery'

const expoPush = new Expo()
const ORDERS_NOTIFICATION_CHANNEL_ID = 'orders-alert-v2'
const ORDER_ALERT_SOUND = 'order_alert.mp3'
const SMS_CONFIRMATION_SENT_AT_KEY = 'smsOrderConfirmationSentAt'
const SMS_CONFIRMATION_MESSAGE_SID_KEY = 'smsOrderConfirmationMessageSid'

function computeDateTimes(data: any) {
  const { date, time, duration } = data
  if (!date || !time) return

  const dateTime = new Date(`${date}T${time}:00.000Z`)
  if (isNaN(dateTime.getTime())) return

  data.dateTime = dateTime.toISOString()
  data.endDateTime = new Date(dateTime.getTime() + (duration ?? 30) * 60_000).toISOString()
}

function getPreviousStatusMetadata(existing: any, nextStatus: string | undefined) {
  const currentMetadata = (existing?.metadata ?? {}) as Record<string, unknown>
  const previousStatus = existing?.status as string | undefined
  const terminalStatuses = ['canceled', 'no_show']

  if (!nextStatus || !previousStatus) return currentMetadata

  if (terminalStatuses.includes(nextStatus) && !terminalStatuses.includes(previousStatus)) {
    return {
      ...currentMetadata,
      previousStatusBeforeTerminal: previousStatus,
    }
  }

  if (!terminalStatuses.includes(nextStatus) && terminalStatuses.includes(previousStatus)) {
    const { previousStatusBeforeTerminal, ...rest } = currentMetadata
    return rest
  }

  return currentMetadata
}

async function resolveOpeningHour(data: any) {
  if (data.openingHour || data.openingHour === null) return

  const { date, time } = data
  if (!date || !time) return

  const expectedMode = data.fulfillmentMethod === 'delivery' ? 'delivery' : 'order'
  const jsDay = new Date(`${date}T12:00:00Z`).getUTCDay()
  const day = jsDay === 0 ? 7 : jsDay
  const timeNum = parseInt(String(time).replace(':', ''), 10)

  const restaurantRef = data.restaurant
  const restaurantId: number | undefined =
    typeof restaurantRef === 'object' ? restaurantRef?.id : typeof restaurantRef === 'number' ? restaurantRef : undefined

  const [oh] = await strapi.db.query('api::opening-hour.opening-hour').findMany({
    where: {
      mode: { $in: expectedMode === 'order' ? ['order', 'takeaway'] : ['delivery'] },
      day,
      open: { $lte: timeNum },
      close: { $gte: timeNum },
      ...(restaurantId ? { restaurant: { id: restaurantId } } : {}),
    },
    limit: 1,
  }) as Array<{ id: number }> | []

  if (oh) data.openingHour = oh.id
}

function emitOrdersChanged(result: any) {
  const io = (strapi as any).io
  if (io) io.emit('bookings:changed', { date: result?.date, bookingKind: 'order' })
}

function emitOrderNew(result: any) {
  const io = (strapi as any).io
  if (!io || !result) return
  io.emit('booking:new', {
    guestName: result.guest?.name ?? 'Guest',
    date: result.date,
    time: result.time,
    people: result.people,
    documentId: result.documentId,
    bookingKind: 'order',
    fulfillmentMethod: result.fulfillmentMethod,
  })
}

async function getOrderNotificationSnapshot(documentId: string) {
  try {
    return await (strapi as any).documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'status',
        'source',
        'fulfillmentMethod',
        'estimatedReadyMinutes',
        'metadata',
      ],
      populate: {
        restaurant: { fields: ['name'] },
      },
    })
  } catch {
    return null
  }
}

async function emitOrderApproved(result: any) {
  const io = (strapi as any).io
  if (!io || !result?.documentId) return
  const order = await getOrderNotificationSnapshot(result.documentId)
  if (!order) return
  io.emit('booking:approved', {
    documentId: order.documentId,
    estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
    restaurantName: order.restaurant?.name ?? null,
  })
}

async function emitOrderDeclined(result: any) {
  const io = (strapi as any).io
  if (!io || !result?.documentId) return
  const order = await getOrderNotificationSnapshot(result.documentId)
  if (!order) return
  io.emit('booking:declined', { documentId: order.documentId })
}

function getMetadata(order: any): Record<string, unknown> {
  return order?.metadata && typeof order.metadata === 'object' && !Array.isArray(order.metadata)
    ? order.metadata
    : {}
}

function getOriginChannel(order: any) {
  const metadata = getMetadata(order)
  return typeof metadata.originChannel === 'string' && metadata.originChannel.trim()
    ? metadata.originChannel.trim()
    : order?.source
}

function shouldSendApprovalSms(order: any) {
  if (process.env.ORDER_CONFIRMATION_SMS_ENABLED === 'false') return false
  if (process.env.ORDER_CONFIRMATION_SMS_ALL_SOURCES === 'true') return true

  return getOriginChannel(order) === 'she_answers'
}

function normalizeSmsRecipient(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function maskSmsRecipient(value: string) {
  const normalized = value.trim()
  if (normalized.length <= 4) return '****'
  return `${'*'.repeat(Math.max(0, normalized.length - 4))}${normalized.slice(-4)}`
}

function buildApprovalSmsBody(order: any) {
  const restaurantName = order?.restaurant?.name ?? 'the restaurant'
  const minutes = Math.max(0, Math.round(Number(order?.estimatedReadyMinutes ?? 0)))
  const minutesLabel = minutes === 1 ? '1 minute' : `${minutes} minutes`
  const fulfillmentLabel = order?.fulfillmentMethod === 'delivery' ? 'delivery' : 'collection'

  return `Your order from ${restaurantName} has been accepted. It will be ready for ${fulfillmentLabel} in ${minutesLabel}.`
}

async function markApprovalSmsSent(order: any, messageSid?: string | null) {
  const metadata = getMetadata(order)

  try {
    await (strapi as any).documents('api::customer-order.customer-order').update({
      documentId: order.documentId,
      data: {
        metadata: {
          ...metadata,
          [SMS_CONFIRMATION_SENT_AT_KEY]: new Date().toISOString(),
          ...(messageSid ? { [SMS_CONFIRMATION_MESSAGE_SID_KEY]: messageSid } : {}),
        },
      },
    })
  } catch (err: any) {
    strapi.log.error(`[sms] failed to mark order confirmation sent for ${order.documentId}: ${err?.message ?? err}`)
  }
}

async function sendOrderApprovalSms(result: any) {
  if (!result?.documentId) return

  try {
    const order = await (strapi as any).documents('api::customer-order.customer-order').findOne({
      documentId: result.documentId,
      fields: [
        'documentId',
        'source',
        'fulfillmentMethod',
        'estimatedReadyMinutes',
        'metadata',
        'sendNotification',
      ],
      populate: {
        restaurant: { fields: ['name'] },
        guest: true,
      },
    })

    if (!order) {
      strapi.log.warn(`[sms] order approval confirmation skipped for ${result.documentId}: order not found`)
      return
    }
    if (order.sendNotification === false) {
      strapi.log.info(`[sms] order approval confirmation skipped for ${order.documentId}: notifications disabled`)
      return
    }
    if (!shouldSendApprovalSms(order)) {
      strapi.log.info(
        `[sms] order approval confirmation skipped for ${order.documentId}: origin ${getOriginChannel(order) ?? 'unknown'} is not enabled`,
      )
      return
    }
    if (order.estimatedReadyMinutes == null) {
      strapi.log.info(`[sms] order approval confirmation skipped for ${order.documentId}: estimated ready time missing`)
      return
    }

    const metadata = getMetadata(order)
    if (metadata[SMS_CONFIRMATION_SENT_AT_KEY]) {
      strapi.log.info(`[sms] order approval confirmation skipped for ${order.documentId}: already sent`)
      return
    }

    const to = normalizeSmsRecipient(order.guest?.phone)
    if (!to) {
      strapi.log.info(`[sms] order approval confirmation skipped for ${order.documentId}: guest phone missing`)
      return
    }

    const smsResult = await sendSms({
      to,
      body: buildApprovalSmsBody(order),
    })

    await markApprovalSmsSent(order, smsResult?.sid ?? null)
    strapi.log.info(
      `[sms] order approval confirmation sent for ${order.documentId} to ${maskSmsRecipient(to)}${smsResult?.sid ? ` (${smsResult.sid})` : ''}`,
    )
  } catch (err: any) {
    strapi.log.error(`[sms] order approval confirmation failed for ${result.documentId}: ${err?.message ?? err}`)
  }
}

async function getRestaurantDocumentIdForOrder(result: any) {
  const restaurantRef = result?.restaurant

  if (typeof restaurantRef === 'string') return restaurantRef
  if (restaurantRef?.documentId) return restaurantRef.documentId

  if (!result?.documentId) return null

  const order = await (strapi as any).documents('api::customer-order.customer-order').findOne({
    documentId: result.documentId,
    populate: {
      restaurant: {
        fields: ['documentId'],
      },
    },
  })

  return order?.restaurant?.documentId ?? null
}

async function broadcastReceiverEvent(result: any, type: 'booking:new' | 'bookings:changed') {
  const broadcast = (strapi as any).broadcastReceiverEvent as
    | ((restaurantDocumentId: string, payload: Record<string, unknown>) => void)
    | undefined

  if (!broadcast || !result?.documentId) return

  const restaurantDocumentId = await getRestaurantDocumentIdForOrder(result)
  if (!restaurantDocumentId) return

  broadcast(restaurantDocumentId, {
    type,
    bookingDocumentId: result.documentId,
    restaurantDocumentId,
    date: result.date,
    time: result.time,
    source: result.source,
    bookingKind: 'order',
    fulfillmentMethod: result.fulfillmentMethod ?? 'pickup',
  })
}

async function dispatchPushForNewOrder(orderDocumentId: string) {
  try {
    const order: any = await (strapi as any)
      .documents('api::customer-order.customer-order')
      .findOne({
        documentId: orderDocumentId,
        populate: {
          restaurant: { fields: ['documentId', 'name', 'slug'] },
          guest: true,
          preOrderItems: { populate: { menuItem: { fields: ['name'] } } },
        },
      })

    if (!order?.restaurant?.documentId) return

    const tokens: any[] = await (strapi as any)
      .documents('api::device-push-token.device-push-token')
      .findMany({
        filters: { restaurant: { documentId: { $eq: order.restaurant.documentId } } },
        fields: ['documentId', 'token', 'nativeToken', 'nativeTokenType', 'deviceId', 'deviceName', 'platform', 'appVersion', 'lastSeenAt'],
      })

    if (tokens.length === 0) {
      recordSunmiDiagnosticEvent({
        eventType: 'server_push_no_registered_device',
        ok: false,
        restaurant: order.restaurant,
        orderDocumentId: order.documentId,
        message: 'No registered Sunmi push tokens for this restaurant.',
      })
      return
    }

    const guestName = order.guest?.name ?? 'Guest'
    const itemCount = (order.preOrderItems ?? []).reduce(
      (sum: number, it: any) => sum + (it.quantity ?? 1),
      0,
    )
    const fulfillmentLabel = order.fulfillmentMethod === 'delivery' ? 'delivery' : 'collection'
    const originChannel =
      typeof order.metadata?.originChannel === 'string' && order.metadata.originChannel.trim()
        ? order.metadata.originChannel.trim()
        : order.source
    const sourceLabel =
      originChannel === 'she_answers'
        ? 'via SheAnswers'
        : originChannel === 'admin_app'
          ? 'via Admin app'
        : originChannel === 'website'
          ? 'via Booking page'
          : originChannel ?? ''
    const title = `New ${fulfillmentLabel} order - ${guestName}${itemCount > 0 ? ` (${itemCount} items)` : ''}`
    const body = [order.comment, sourceLabel].filter(Boolean).join(' - ')

    const nativeSucceededPushTokenIds = new Set<string>()
    const nativeTargets = tokens.filter((t) => t.platform === 'android' && typeof t.nativeToken === 'string' && t.nativeToken.trim())
    if (nativeTargets.length > 0 && isFcmConfigured()) {
      const strapiPublicBase = (process.env.STRAPI_PUBLIC_URL || 'http://localhost:1337').replace(/\/+$/, '')
      for (const target of nativeTargets) {
        const deliveryId = createSunmiDeliveryId()
        const deliverySecret = createSunmiDeliverySecret({
          deliveryId,
          orderDocumentId: order.documentId,
          deviceId: target.deviceId ?? null,
        })

        try {
          const result = await sendFcmDataMessage({
            token: target.nativeToken,
            data: {
              type: 'sunmi_order_alarm',
              bookingDocumentId: order.documentId,
              orderDocumentId: order.documentId,
              restaurantDocumentId: order.restaurant.documentId,
              title,
              body,
              source: order.source,
              isCollection: true,
              fulfillmentMethod: order.fulfillmentMethod ?? 'pickup',
              deviceId: target.deviceId ?? '',
              deliveryId,
              deliverySecret,
              ackUrl: `${strapiPublicBase}/api/public/sunmi-delivery-ack`,
            },
          })
          recordSunmiDiagnosticEvent({
            eventType: 'server_native_fcm_sent',
            ok: true,
            restaurant: order.restaurant,
            deviceId: target.deviceId ?? null,
            deviceName: target.deviceName ?? null,
            platform: target.platform ?? null,
            appVersion: target.appVersion ?? null,
            pushTokenDocumentId: target.documentId ?? null,
            orderDocumentId: order.documentId,
            message: 'Native FCM order alarm sent to Sunmi device.',
            details: { deliveryId, nativeTokenType: target.nativeTokenType ?? null, result },
          })
          if (target.documentId) nativeSucceededPushTokenIds.add(target.documentId)
        } catch (err: any) {
          recordSunmiDiagnosticEvent({
            eventType: 'server_native_fcm_failed',
            ok: false,
            restaurant: order.restaurant,
            deviceId: target.deviceId ?? null,
            deviceName: target.deviceName ?? null,
            platform: target.platform ?? null,
            appVersion: target.appVersion ?? null,
            pushTokenDocumentId: target.documentId ?? null,
            orderDocumentId: order.documentId,
            message: err?.message ?? String(err),
            details: { deliveryId, nativeTokenType: target.nativeTokenType ?? null },
          })
        }
      }
    } else if (nativeTargets.length > 0) {
      recordSunmiDiagnosticEvent({
        eventType: 'server_native_fcm_skipped',
        ok: false,
        restaurant: order.restaurant,
        orderDocumentId: order.documentId,
        message: 'Native FCM tokens exist, but Firebase service account is not configured.',
        details: { nativeTargetCount: nativeTargets.length },
      })
    }

    const pushTargets = tokens
      .filter((t) => !nativeSucceededPushTokenIds.has(t.documentId))
      .filter((t) => {
        const valid = t.token && Expo.isExpoPushToken(t.token)
        if (!valid) {
          recordSunmiDiagnosticEvent({
            eventType: 'server_push_invalid_token',
            ok: false,
            restaurant: order.restaurant,
            deviceId: t.deviceId ?? null,
            deviceName: t.deviceName ?? null,
            platform: t.platform ?? null,
            appVersion: t.appVersion ?? null,
            pushTokenDocumentId: t.documentId ?? null,
            orderDocumentId: order.documentId,
            message: 'Registered push token is not a valid Expo push token.',
          })
        }
        return valid
      })
      .map((t) => ({
        tokenInfo: t,
        message: {
          to: t.token,
          sound: ORDER_ALERT_SOUND,
          title,
          body,
          data: {
            bookingDocumentId: order.documentId,
            source: order.source,
            isCollection: true,
          },
          priority: 'high',
          ttl: 0,
          channelId: ORDERS_NOTIFICATION_CHANNEL_ID,
        } as ExpoPushMessage,
      }))

    if (pushTargets.length === 0) return

    const messages = pushTargets.map((target) => target.message)
    const chunks = expoPush.chunkPushNotifications(messages)
    let offset = 0
    for (const chunk of chunks) {
      const chunkTargets = pushTargets.slice(offset, offset + chunk.length)
      offset += chunk.length
      try {
        const tickets = await expoPush.sendPushNotificationsAsync(chunk)
        tickets.forEach((ticket: any, index: number) => {
          const target = chunkTargets[index]?.tokenInfo
          recordSunmiDiagnosticEvent({
            eventType: ticket?.status === 'ok' ? 'server_push_sent' : 'server_push_failed',
            ok: ticket?.status === 'ok',
            restaurant: order.restaurant,
            deviceId: target?.deviceId ?? null,
            deviceName: target?.deviceName ?? null,
            platform: target?.platform ?? null,
            appVersion: target?.appVersion ?? null,
            pushTokenDocumentId: target?.documentId ?? null,
            orderDocumentId: order.documentId,
            message: ticket?.status === 'ok' ? 'Expo accepted push notification.' : (ticket?.message ?? 'Expo rejected push notification.'),
            details: { ticket, ttl: 0, lastSeenAt: target?.lastSeenAt ?? null },
          })
        })
      } catch (err: any) {
        strapi.log.error(`[push] Expo send failed: ${err?.message ?? err}`)
        for (const target of chunkTargets) {
          recordSunmiDiagnosticEvent({
            eventType: 'server_push_failed',
            ok: false,
            restaurant: order.restaurant,
            deviceId: target.tokenInfo?.deviceId ?? null,
            deviceName: target.tokenInfo?.deviceName ?? null,
            platform: target.tokenInfo?.platform ?? null,
            appVersion: target.tokenInfo?.appVersion ?? null,
            pushTokenDocumentId: target.tokenInfo?.documentId ?? null,
            orderDocumentId: order.documentId,
            message: err?.message ?? String(err),
            details: { ttl: 0, lastSeenAt: target.tokenInfo?.lastSeenAt ?? null },
          })
        }
      }
    }
  } catch (err: any) {
    strapi.log.error(`[push] order dispatch error: ${err?.message ?? err}`)
  }
}

export default {
  async beforeCreate(event: any) {
    const { data } = event.params
    computeDateTimes(data)
    await resolveOpeningHour(data)
  },

  async beforeUpdate(event: any) {
    const { data } = event.params
    const existing = await (strapi as any).documents('api::customer-order.customer-order').findOne({
      documentId: event.params.where.documentId,
      fields: ['status', 'date', 'time', 'duration', 'metadata'],
    })

    if (data.date || data.time || data.duration) {
      if (existing) {
        data.date = data.date ?? existing.date
        data.time = data.time ?? existing.time
        data.duration = data.duration ?? existing.duration
      }
      computeDateTimes(data)
      await resolveOpeningHour(data)
    }

    if (data.status) {
      event.state.previousStatus = existing?.status
      data.metadata = getPreviousStatusMetadata(existing, data.status)
    }
  },

  async afterCreate(event: any) {
    emitOrdersChanged(event.result)
    emitOrderNew(event.result)
    await broadcastReceiverEvent(event.result, 'booking:new')

    if (event.result?.documentId) {
      await dispatchPushForNewOrder(event.result.documentId)
    }
  },

  async afterUpdate(event: any) {
    emitOrdersChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')

    const newStatus = event.result?.status
    const prevStatus = event.state?.previousStatus
    if (newStatus && prevStatus && newStatus !== prevStatus) {
      if (prevStatus === 'request' && newStatus === 'approved') {
        strapi.log.info(`[sms] order approval transition detected for ${event.result?.documentId}`)
        await emitOrderApproved(event.result)
        await sendOrderApprovalSms(event.result)
      } else if (newStatus === 'canceled') {
        await emitOrderDeclined(event.result)
      }
    }
  },

  async afterDelete(event: any) {
    emitOrdersChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')
  },
}
