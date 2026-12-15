import { Expo, type ExpoPushMessage } from 'expo-server-sdk'
import { recordNativeFcmSkippedTargets, recordSunmiDiagnosticEvent } from '../../../../services/sunmiDiagnostics'
import { isFcmConfigured, isFcmUnregisteredError, sendFcmDataMessage } from '../../../../services/fcm'
import { createSunmiDeliveryId, createSunmiDeliverySecret } from '../../../../services/sunmiDelivery'
import { enqueueSunmiCustomerOrder } from '../../../../services/sunmiPrintQueue'
import { notifyOrderEvent } from '../../../../services/ntfy'
import {
  recordReadyTimeSmsWaitingForApproval,
  sendReadyTimeSmsForApprovedOrder,
} from '../../../../services/twilioSmsDiagnostics'

const expoPush = new Expo()
const ORDERS_NOTIFICATION_CHANNEL_ID = 'orders-alert-v2'
const ORDER_ALERT_SOUND = 'order_alert.mp3'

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

function zonedDateTimeToUtc(date: string, time: string, timezoneId: string | null | undefined) {
  const timeZone = timezoneId || 'UTC'
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0)
  let utc = new Date(targetAsUtc)
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })

  for (let i = 0; i < 3; i += 1) {
    const parts = formatter.formatToParts(utc)
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    const zonedAsUtc = Date.UTC(
      Number(part('year')),
      Number(part('month')) - 1,
      Number(part('day')),
      Number(part('hour') === '24' ? '00' : part('hour')),
      Number(part('minute')),
      Number(part('second')),
    )
    const diff = targetAsUtc - zonedAsUtc
    if (diff === 0) break
    utc = new Date(utc.getTime() + diff)
  }

  return Number.isFinite(utc.getTime()) ? utc : null
}

function getEstimatedReadyAt(order: any) {
  if (order.estimatedReadyMinutes != null && order.updatedAt) {
    const acceptedAt = new Date(order.updatedAt).getTime()
    const minutes = Number(order.estimatedReadyMinutes)
    if (Number.isFinite(acceptedAt) && Number.isFinite(minutes)) {
      return new Date(acceptedAt + minutes * 60_000).toISOString()
    }
  }

  if (order.status === 'approved' && order.date && order.time) {
    const readyAt = zonedDateTimeToUtc(order.date, order.time, order.restaurant?.timezoneId)
    if (readyAt) return readyAt.toISOString()
  }

  if (order.status === 'approved' && order.dateTime) {
    const readyAt = new Date(order.dateTime)
    if (Number.isFinite(readyAt.getTime())) return readyAt.toISOString()
  }

  return null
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

async function releaseProductionAllocations(orderDocumentId: string | null | undefined) {
  if (!orderDocumentId) return
  try {
    const allocations = await (strapi as any).documents('api::production-allocation.production-allocation').findMany({
      filters: { customerOrder: { documentId: { $eq: orderDocumentId } }, status: { $notIn: ['cancelled', 'ready'] } },
      fields: ['documentId'], pagination: { pageSize: 100 },
    })
    for (const allocation of allocations ?? []) {
      await (strapi as any).documents('api::production-allocation.production-allocation').update({
        documentId: allocation.documentId,
        data: { status: 'cancelled' },
      })
    }
    const io = (strapi as any).io
    if (io) io.emit('production:changed', { orderDocumentId })
  } catch (error: any) {
    ;(strapi as any).log.warn(`Production allocation release failed for ${orderDocumentId}: ${error?.message ?? error}`)
  }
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
        'date',
        'time',
        'dateTime',
        'estimatedReadyMinutes',
        'updatedAt',
        'metadata',
      ],
      populate: {
        restaurant: { fields: ['documentId', 'name', 'slug', 'timezoneId'] },
      },
    })
  } catch {
    return null
  }
}

async function getOrderNtfySnapshot(documentId: string) {
  try {
    return await (strapi as any).documents('api::customer-order.customer-order').findOne({
      documentId,
      fields: [
        'documentId',
        'status',
        'source',
        'fulfillmentMethod',
        'date',
        'time',
        'asap',
        'deliveryFee',
        'seenByRestaurant',
        'createdAt',
        'updatedAt',
      ],
      populate: {
        restaurant: { fields: ['documentId', 'name', 'slug', 'languageCode'] },
        guest: true,
        preOrderItems: { populate: { menuItem: { fields: ['name', 'soldByWeight'] } } },
      },
    })
  } catch {
    return null
  }
}

function notificationText(order: any, en: string, it: string) {
  return String(order.restaurant?.languageCode ?? '').split('-')[0] === 'it' ? it : en
}
function notificationStatus(order: any, status: string) {
  const italian: Record<string, string> = { request: 'in attesa', approved: 'confermato', arrived: 'pronto', in_delivery: 'in consegna', left: 'completato', canceled: 'annullato', no_show: 'non presentato', seated: 'in corso', waitlist: "in lista d'attesa" }
  return notificationText(order, status, italian[status] ?? status)
}
async function notifyOrderCreated(result: any) {
  if (!result?.documentId) return
  const order = await getOrderNtfySnapshot(result.documentId)
  if (!order) return

  const itemCount = (order.preOrderItems ?? []).reduce(
    (sum: number, item: any) => sum + (Number(item.quantity) || 1),
    0,
  )
  await notifyOrderEvent({
    eventType: 'order_created',
    title: `${notificationText(order, "New order", "Nuovo ordine")} - ${order.restaurant?.name ?? order.restaurant?.slug ?? 'restaurant'}`,
    message: notificationText(order, `${order.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Pickup'} order created for ${order.guest?.name ?? 'Guest'}.`, `Ordine ${order.fulfillmentMethod === 'delivery' ? 'con consegna' : 'da ritirare'} creato per ${order.guest?.name ?? 'Ospite'}.`),
    restaurant: order.restaurant,
    orderDocumentId: order.documentId,
    priority: 'high',
    tags: ['shopping_cart'],
    details: {
      orderDocumentId: order.documentId,
      source: order.source,
      fulfillmentMethod: order.fulfillmentMethod,
      asap: order.asap,
      date: order.date,
      time: order.time,
      guestName: order.guest?.name ?? null,
      guestPhone: order.guest?.phone ?? null,
      itemCount,
      items: (order.preOrderItems ?? []).map((item: any) => ({
        name: item.menuItem?.name ?? 'Item',
        quantity: item.quantity ?? 1,
        ...(item.weightGrams != null ? { weightGrams: item.weightGrams } : {}),
      })),
      deliveryFee: order.deliveryFee ?? 0,
      seenByRestaurant: order.seenByRestaurant === true,
    },
  })
}

async function notifyOrderStatusChanged(result: any, previousStatus: string | undefined) {
  if (!result?.documentId || !previousStatus || previousStatus === result.status) return
  const order = await getOrderNtfySnapshot(result.documentId)
  if (!order) return

  await notifyOrderEvent({
    eventType: 'order_status_changed',
    title: `${notificationText(order, "Order", "Ordine")} ${notificationStatus(order, order.status)} - ${order.restaurant?.name ?? order.restaurant?.slug ?? 'restaurant'}`,
    message: notificationText(order, `Order ${order.documentId} changed from ${previousStatus} to ${order.status}.`, `Ordine ${order.documentId}: da ${notificationStatus(order, previousStatus)} a ${notificationStatus(order, order.status)}.`),
    restaurant: order.restaurant,
    orderDocumentId: order.documentId,
    priority: order.status === 'canceled' ? 'high' : 'default',
    tags: order.status === 'canceled' ? ['x'] : ['information_source'],
    details: {
      previousStatus,
      status: order.status,
      source: order.source,
      fulfillmentMethod: order.fulfillmentMethod,
      asap: order.asap,
      date: order.date,
      time: order.time,
      guestName: order.guest?.name ?? null,
      seenByRestaurant: order.seenByRestaurant === true,
    },
  })
}

async function emitOrderApproved(result: any) {
  const io = (strapi as any).io
  if (!io || !result?.documentId) return
  const order = await getOrderNotificationSnapshot(result.documentId)
  if (!order) return
  io.emit('booking:approved', {
    documentId: order.documentId,
    estimatedReadyMinutes: order.estimatedReadyMinutes ?? null,
    estimatedReadyAt: getEstimatedReadyAt(order),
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
          restaurant: { fields: ['documentId', 'name', 'slug', 'languageCode'] },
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

    const guestName = order.guest?.name ?? notificationText(order, 'Guest', 'Ospite')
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
          ? notificationText(order, 'via Admin app', 'dall’app amministrazione')
        : originChannel === 'website'
          ? notificationText(order, 'via Booking page', 'dalla pagina prenotazioni')
          : originChannel ?? ''
    const title = notificationText(order, `New ${fulfillmentLabel} order - ${guestName}${itemCount > 0 ? ` (${itemCount} items)` : ''}`, `Nuovo ordine ${order.fulfillmentMethod === 'delivery' ? 'con consegna' : 'da ritirare'} - ${guestName}${itemCount > 0 ? ` (${itemCount} articoli)` : ''}`)
    const body = [order.comment, sourceLabel].filter(Boolean).join(' - ')

    const nativeSucceededPushTokenIds = new Set<string>()
    const nativeTargets = tokens.filter((t) => t.platform === 'android' && typeof t.nativeToken === 'string' && t.nativeToken.trim())
    const getReceiverConnections = (strapi as any).getReceiverConnections
    const liveReceivers = typeof getReceiverConnections === 'function'
      ? getReceiverConnections([order.restaurant.documentId])
      : []
    recordNativeFcmSkippedTargets({
      restaurant: order.restaurant,
      orderDocumentId: order.documentId,
      tokenDevices: tokens,
      liveReceivers,
    })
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
          if (target.documentId && isFcmUnregisteredError(err)) {
            try {
              await (strapi as any).documents('api::device-push-token.device-push-token').delete({
                documentId: target.documentId,
              })
              recordSunmiDiagnosticEvent({
                eventType: 'server_push_token_deleted',
                ok: null,
                restaurant: order.restaurant,
                deviceId: target.deviceId ?? null,
                deviceName: target.deviceName ?? null,
                platform: target.platform ?? null,
                appVersion: target.appVersion ?? null,
                pushTokenDocumentId: target.documentId,
                orderDocumentId: order.documentId,
                message: 'Deleted unregistered Firebase token. Open the Sunmi app once to register a fresh token.',
                details: { reason: 'FCM_UNREGISTERED' },
              })
            } catch (deleteErr: any) {
              recordSunmiDiagnosticEvent({
                eventType: 'server_push_token_delete_failed',
                ok: false,
                restaurant: order.restaurant,
                deviceId: target.deviceId ?? null,
                deviceName: target.deviceName ?? null,
                platform: target.platform ?? null,
                appVersion: target.appVersion ?? null,
                pushTokenDocumentId: target.documentId,
                orderDocumentId: order.documentId,
                message: deleteErr?.message ?? String(deleteErr),
                details: { reason: 'FCM_UNREGISTERED' },
              })
            }
          }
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
        if (typeof t.token !== 'string' || !t.token.trim()) return false
        const valid = Expo.isExpoPushToken(t.token)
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
          ttl: 300,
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
            details: { ticket, ttl: 300, lastSeenAt: target?.lastSeenAt ?? null },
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
            details: { ttl: 300, lastSeenAt: target.tokenInfo?.lastSeenAt ?? null },
          })
        }
      }
    }
  } catch (err: any) {
    strapi.log.error(`[push] order dispatch error: ${err?.message ?? err}`)
  }
}

function isCardOrderAwaitingPayment(order: any) {
  return order?.paymentMethod === 'card' && order?.paymentStatus !== 'paid'
}

async function releaseOrderToRestaurant(order: any) {
  if (!order?.documentId) return
  emitOrderNew(order)
  await broadcastReceiverEvent(order, 'booking:new')
  await notifyOrderCreated(order)
  await dispatchPushForNewOrder(order.documentId)
  await recordReadyTimeSmsWaitingForApproval({
    orderDocumentId: order.documentId,
    contentTypeUid: 'api::customer-order.customer-order',
  })
}

export async function publishOrderCreated(order: any) {
  emitOrdersChanged(order)
  if (!isCardOrderAwaitingPayment(order)) {
    await releaseOrderToRestaurant(order)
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
      fields: ['status', 'date', 'time', 'duration', 'metadata', 'paymentStatus'],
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
    if (data.paymentStatus) {
      event.state.previousPaymentStatus = existing?.paymentStatus
    }
  },

  async afterCreate(event: any) {
    // Production-board clients use the database-backed allocation endpoint and
    // must refresh even when notification publishing is intentionally skipped.
    emitOrdersChanged(event.result)
    if (
      event.result?.metadata?.slotCapacityManaged === true ||
      event.params?.data?.metadata?.slotCapacityManaged === true
    ) return
    await publishOrderCreated(event.result)
  },

  async afterUpdate(event: any) {
    emitOrdersChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')

    const previousPaymentStatus = event.state?.previousPaymentStatus
    if (
      event.result?.paymentMethod === 'card' &&
      event.result?.paymentStatus === 'paid' &&
      previousPaymentStatus &&
      previousPaymentStatus !== 'paid'
    ) {
      await releaseOrderToRestaurant(event.result)
      if (event.result?.status === 'approved') {
        await sendReadyTimeSmsForApprovedOrder({
          orderDocumentId: event.result.documentId,
          contentTypeUid: 'api::customer-order.customer-order',
        })
      }
    }

    const newStatus = event.result?.status
    const prevStatus = event.state?.previousStatus
    if (newStatus === 'canceled' && prevStatus !== 'canceled') {
      await releaseProductionAllocations(event.result?.documentId)
    }
    if (newStatus && prevStatus && newStatus !== prevStatus) {
      await notifyOrderStatusChanged(event.result, prevStatus)
      if (prevStatus === 'request' && newStatus === 'approved') {
        strapi.log.info(`[sms] order approval transition detected for ${event.result?.documentId}`)
        await emitOrderApproved(event.result)
        await enqueueSunmiCustomerOrder(event.result)
      } else if (newStatus === 'canceled') {
        await emitOrderDeclined(event.result)
      }
    }

    if (event.result?.documentId && newStatus === 'approved') {
      await sendReadyTimeSmsForApprovedOrder({
        orderDocumentId: event.result.documentId,
        contentTypeUid: 'api::customer-order.customer-order',
      })
    }
  },

  async afterDelete(event: any) {
    emitOrdersChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')
  },
}
