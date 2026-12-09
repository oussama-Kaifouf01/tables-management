import { rebuildDayLayouts } from '../../../../utils/rebuildDayLayouts'
import { PLAN_LIMITS, getMonthlyBookingCounts, type Plan } from '../../../../utils/planLimits'
import { Expo, type ExpoPushMessage } from 'expo-server-sdk'
import { recordNativeFcmSkippedTargets, recordSunmiDiagnosticEvent } from '../../../../services/sunmiDiagnostics'
import { isFcmConfigured, isFcmUnregisteredError, sendFcmDataMessage } from '../../../../services/fcm'
import { createSunmiDeliveryId, createSunmiDeliverySecret } from '../../../../services/sunmiDelivery'
import {
  recordReadyTimeSmsWaitingForApproval,
  sendReadyTimeSmsForApprovedOrder,
} from '../../../../services/twilioSmsDiagnostics'
import {
  getBookingKind,
  getFulfillmentMethod,
  getOriginChannel,
  isOrderBooking,
} from '../../../../utils/bookingSemantics'

const expoPush = new Expo()
const ORDERS_NOTIFICATION_CHANNEL_ID = 'orders-alert-v2'
const ORDER_ALERT_SOUND = 'order_alert.mp3'

async function dispatchPushForNewBooking(bookingDocumentId: string) {
  try {
    const booking: any = await (strapi as any)
      .documents('api::booking.booking')
      .findOne({
        documentId: bookingDocumentId,
        populate: {
          restaurant: { fields: ['documentId', 'name', 'slug', 'languageCode'] },
          guest: true,
          preOrderItems: { populate: { menuItem: { fields: ['name'] } } },
        },
      })

    if (!booking?.restaurant?.documentId) return

    const tokens: any[] = await (strapi as any)
      .documents('api::device-push-token.device-push-token')
      .findMany({
        filters: { restaurant: { documentId: { $eq: booking.restaurant.documentId } } },
        fields: ['documentId', 'token', 'nativeToken', 'nativeTokenType', 'deviceId', 'deviceName', 'platform', 'appVersion', 'lastSeenAt'],
      })

    if (tokens.length === 0) {
      recordSunmiDiagnosticEvent({
        eventType: 'server_push_no_registered_device',
        ok: false,
        restaurant: booking.restaurant,
        orderDocumentId: booking.documentId,
        message: 'No registered Sunmi push tokens for this restaurant.',
      })
      return
    }

    const italian = String(booking.restaurant?.languageCode ?? '').split('-')[0] === 'it'
    const guestName = booking.guest?.name ?? (italian ? 'Ospite' : 'Guest')
    const isCollection = isOrderBooking(booking)
    const itemCount = (booking.preOrderItems ?? []).reduce(
      (sum: number, it: any) => sum + (it.quantity ?? 1),
      0,
    )

    const title = isCollection
      ? `${italian ? "Nuovo ordine da asporto" : "New collection order"} — ${guestName}${itemCount > 0 ? ` (${itemCount} ${italian ? "articoli" : "items"})` : ''}`
      : `${italian ? "Nuova prenotazione" : "New booking"} — ${guestName}, ${booking.people} ${italian ? "persone alle" : "ppl @"} ${booking.time ?? ''}`.trim()

    const originChannel = getOriginChannel(booking)
    const sourceLabel =
      originChannel === 'she_answers'
        ? 'via SheAnswers'
        : originChannel === 'website'
          ? (italian ? 'dalla pagina prenotazioni' : 'via Booking page')
          : originChannel ?? ''

    const body = [booking.comment, sourceLabel].filter(Boolean).join(' · ')

    const nativeSucceededPushTokenIds = new Set<string>()
    const nativeTargets = tokens.filter((t) => t.platform === 'android' && typeof t.nativeToken === 'string' && t.nativeToken.trim())
    const getReceiverConnections = (strapi as any).getReceiverConnections
    const liveReceivers = typeof getReceiverConnections === 'function'
      ? getReceiverConnections([booking.restaurant.documentId])
      : []
    recordNativeFcmSkippedTargets({
      restaurant: booking.restaurant,
      orderDocumentId: booking.documentId,
      tokenDevices: tokens,
      liveReceivers,
    })
    if (nativeTargets.length > 0 && isFcmConfigured()) {
      const strapiPublicBase = (process.env.STRAPI_PUBLIC_URL || 'http://localhost:1337').replace(/\/+$/, '')
      for (const target of nativeTargets) {
        const deliveryId = createSunmiDeliveryId()
        const deliverySecret = createSunmiDeliverySecret({
          deliveryId,
          orderDocumentId: booking.documentId,
          deviceId: target.deviceId ?? null,
        })

        try {
          const result = await sendFcmDataMessage({
            token: target.nativeToken,
            data: {
              type: 'sunmi_order_alarm',
              bookingDocumentId: booking.documentId,
              orderDocumentId: booking.documentId,
              restaurantDocumentId: booking.restaurant.documentId,
              title,
              body,
              source: booking.source,
              isCollection,
              fulfillmentMethod: getFulfillmentMethod(booking),
              deviceId: target.deviceId ?? '',
              deliveryId,
              deliverySecret,
              ackUrl: `${strapiPublicBase}/api/public/sunmi-delivery-ack`,
            },
          })
          recordSunmiDiagnosticEvent({
            eventType: 'server_native_fcm_sent',
            ok: true,
            restaurant: booking.restaurant,
            deviceId: target.deviceId ?? null,
            deviceName: target.deviceName ?? null,
            platform: target.platform ?? null,
            appVersion: target.appVersion ?? null,
            pushTokenDocumentId: target.documentId ?? null,
            orderDocumentId: booking.documentId,
            message: 'Native FCM alarm sent to Sunmi device.',
            details: { deliveryId, nativeTokenType: target.nativeTokenType ?? null, result },
          })
          if (target.documentId) nativeSucceededPushTokenIds.add(target.documentId)
        } catch (err: any) {
          recordSunmiDiagnosticEvent({
            eventType: 'server_native_fcm_failed',
            ok: false,
            restaurant: booking.restaurant,
            deviceId: target.deviceId ?? null,
            deviceName: target.deviceName ?? null,
            platform: target.platform ?? null,
            appVersion: target.appVersion ?? null,
            pushTokenDocumentId: target.documentId ?? null,
            orderDocumentId: booking.documentId,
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
                restaurant: booking.restaurant,
                deviceId: target.deviceId ?? null,
                deviceName: target.deviceName ?? null,
                platform: target.platform ?? null,
                appVersion: target.appVersion ?? null,
                pushTokenDocumentId: target.documentId,
                orderDocumentId: booking.documentId,
                message: 'Deleted unregistered Firebase token. Open the Sunmi app once to register a fresh token.',
                details: { reason: 'FCM_UNREGISTERED' },
              })
            } catch (deleteErr: any) {
              recordSunmiDiagnosticEvent({
                eventType: 'server_push_token_delete_failed',
                ok: false,
                restaurant: booking.restaurant,
                deviceId: target.deviceId ?? null,
                deviceName: target.deviceName ?? null,
                platform: target.platform ?? null,
                appVersion: target.appVersion ?? null,
                pushTokenDocumentId: target.documentId,
                orderDocumentId: booking.documentId,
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
        restaurant: booking.restaurant,
        orderDocumentId: booking.documentId,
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
            restaurant: booking.restaurant,
            deviceId: t.deviceId ?? null,
            deviceName: t.deviceName ?? null,
            platform: t.platform ?? null,
            appVersion: t.appVersion ?? null,
            pushTokenDocumentId: t.documentId ?? null,
            orderDocumentId: booking.documentId,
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
            bookingDocumentId: booking.documentId,
            source: booking.source,
            isCollection,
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
            restaurant: booking.restaurant,
            deviceId: target?.deviceId ?? null,
            deviceName: target?.deviceName ?? null,
            platform: target?.platform ?? null,
            appVersion: target?.appVersion ?? null,
            pushTokenDocumentId: target?.documentId ?? null,
            orderDocumentId: booking.documentId,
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
            restaurant: booking.restaurant,
            deviceId: target.tokenInfo?.deviceId ?? null,
            deviceName: target.tokenInfo?.deviceName ?? null,
            platform: target.tokenInfo?.platform ?? null,
            appVersion: target.tokenInfo?.appVersion ?? null,
            pushTokenDocumentId: target.tokenInfo?.documentId ?? null,
            orderDocumentId: booking.documentId,
            message: err?.message ?? String(err),
            details: { ttl: 300, lastSeenAt: target.tokenInfo?.lastSeenAt ?? null },
          })
        }
      }
    }
  } catch (err: any) {
    strapi.log.error(`[push] dispatch error: ${err?.message ?? err}`)
  }
}

// ── POS order automation ───────────────────────────────────────────────────────

const TAX_RATES: Record<string, number> = { standard: 0.20, reduced: 0.10, zero: 0.00 }

function selectedOptionTotal(selectedOptions: unknown): number {
  if (!Array.isArray(selectedOptions)) return 0
  return selectedOptions.reduce((sum, option: any) => {
    const quantity = Math.max(1, Number(option?.quantity) || 1)
    const priceDelta = Number(option?.priceDelta ?? 0)
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0)
  }, 0)
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

async function createPOSOrderFromBooking(bookingDocumentId: string) {
  try {
    const booking = await (strapi as any).documents('api::booking.booking').findOne({
      documentId: bookingDocumentId,
      populate: {
        bookingTables: { populate: { table: true } },
        preOrderItems: { populate: { menuItem: { populate: ['variants'] }, variant: true } },
        restaurant: true,
      },
    })
    if (!booking) return

    // Only create if no active POS order already exists for this booking
    const existing = await (strapi as any).documents('api::pos-order.pos-order').findMany({
      filters: {
        booking: { documentId: { $eq: bookingDocumentId } },
        status: { $notIn: ['voided', 'closed'] },
      },
      limit: 1,
    })
    if (existing.length > 0) return

    const table = booking.bookingTables?.[0]?.table
    if (!table) {
      strapi.log.warn(`[POS] Booking ${bookingDocumentId} arrived but has no table assigned — skipping POS order creation`)
      return
    }

    const sessions = await (strapi as any).documents('api::pos-day-session.pos-day-session').findMany({
      filters: { restaurant: { documentId: { $eq: booking.restaurant?.documentId } }, status: { $eq: 'open' } },
      sort: ['openedAt:desc', 'createdAt:desc'], pagination: { pageSize: 1 },
    })
    const daySession = sessions?.[0]
    if (!daySession) {
      strapi.log.info(`[POS] Booking ${bookingDocumentId} arrived while the POS day is closed — order creation deferred`)
      return
    }

    const order = await (strapi as any).documents('api::pos-order.pos-order').create({
      data: {
        bookosId: makeId('pos'),
        status: 'open',
        covers: booking.people ?? 2,
        notes: booking.comment || booking.note || '',
        openedAt: new Date().toISOString(),
        daySessionId: daySession.documentId,
        restaurant: booking.restaurant?.documentId,
        table: table.documentId,
        booking: bookingDocumentId,
      },
    })

    for (const item of booking.preOrderItems ?? []) {
      if (!item.menuItem) continue
      const priceDelta = item.variant?.priceDelta ?? 0
      const baseWithVariant = (item.menuItem.basePrice ?? 0) + priceDelta
      const unitPrice = item.menuItem.soldByWeight === true && item.weightGrams != null
        ? baseWithVariant * Number(item.weightGrams) / 1000 + selectedOptionTotal(item.selectedOptions)
        : baseWithVariant + selectedOptionTotal(item.selectedOptions)
      const taxRate = TAX_RATES[item.menuItem.taxClass ?? 'standard'] ?? 0.20

      await (strapi as any).documents('api::pos-order-item.pos-order-item').create({
        data: {
          bookosId: makeId('poi'),
          order: order.documentId,
          menuItem: item.menuItem.documentId,
          variant: item.variant?.documentId ?? null,
          quantity: item.quantity ?? 1,
          weightGrams: item.weightGrams ?? null,
          weightIsEstimate: item.weightIsEstimate ?? (item.weightGrams != null),
          unitPrice,
          taxRate,
          modifiers: item.selectedOptions ?? [],
          course: item.course ?? 'main',
          notes: item.notes ?? '',
          status: 'pending',
        },
      })
    }

    strapi.log.info(`[POS] Created order ${order.documentId} for booking ${bookingDocumentId} on table ${table.documentId}`)
  } catch (err) {
    strapi.log.error('[POS] createPOSOrderFromBooking failed:', err)
  }
}

async function voidBookingPOSOrders(bookingDocumentId: string) {
  try {
    const orders = await (strapi as any).documents('api::pos-order.pos-order').findMany({
      filters: {
        booking: { documentId: { $eq: bookingDocumentId } },
        status: { $in: ['open', 'sent', 'partially_paid'] },
      },
    })

    const now = new Date().toISOString()
    for (const o of orders) {
      await (strapi as any).documents('api::pos-order.pos-order').update({
        documentId: o.documentId,
        data: { status: 'voided', closedAt: now },
      })
    }

    if (orders.length > 0) {
      strapi.log.info(`[POS] Voided ${orders.length} POS order(s) for booking ${bookingDocumentId}`)
    }
  } catch (err) {
    strapi.log.error('[POS] voidBookingPOSOrders failed:', err)
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function computeDateTimes(data: any) {
  const { date, time, duration } = data
  if (!date || !time) return

  // Combine date + time into ISO datetime (treat as UTC)
  const dateTime = new Date(`${date}T${time}:00.000Z`)
  if (isNaN(dateTime.getTime())) return

  data.dateTime = dateTime.toISOString()
  data.endDateTime = new Date(dateTime.getTime() + (duration ?? 90) * 60_000).toISOString()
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

function getEstimatedReadyAt(booking: any) {
  if (booking.estimatedReadyMinutes != null && booking.updatedAt) {
    const acceptedAt = new Date(booking.updatedAt).getTime()
    const minutes = Number(booking.estimatedReadyMinutes)
    if (Number.isFinite(acceptedAt) && Number.isFinite(minutes)) {
      return new Date(acceptedAt + minutes * 60_000).toISOString()
    }
  }

  if (booking.status === 'approved' && booking.date && booking.time) {
    const readyAt = zonedDateTimeToUtc(booking.date, booking.time, booking.restaurant?.timezoneId)
    if (readyAt) return readyAt.toISOString()
  }

  if (booking.status === 'approved' && booking.dateTime) {
    const readyAt = new Date(booking.dateTime)
    if (Number.isFinite(readyAt.getTime())) return readyAt.toISOString()
  }

  return null
}

async function resolveOpeningHour(data: any) {
  // Only resolve if openingHour not already supplied
  if (data.openingHour || data.openingHour === null) return

  const { date, time } = data
  if (!date || !time) return

  const bookingKind = getBookingKind(data)
  const fulfillmentMethod = getFulfillmentMethod(data)
  const expectedMode =
    bookingKind === 'order'
      ? fulfillmentMethod === 'delivery'
        ? 'delivery'
        : 'order'
      : 'booking'

  // day: 1=Mon … 6=Sat, 7=Sun (our convention)
  const jsDay = new Date(`${date}T12:00:00Z`).getUTCDay()
  const day = jsDay === 0 ? 7 : jsDay

  // time as HHMM number e.g. "19:00" → 1900
  const timeNum = parseInt(time.replace(':', ''), 10)

  // Resolve restaurant id
  const restaurantId: number | undefined =
    typeof data.restaurant === 'object' ? data.restaurant?.id : data.restaurant

  const filters: Record<string, unknown> = {
    day: { $eq: day },
    open: { $lte: timeNum },
    close: { $gte: timeNum },
  }
  if (restaurantId) filters['restaurant'] = { id: { $eq: restaurantId } }

  // Use db.query to get the integer id needed for the FK relation
  const [oh] = await strapi.db.query('api::opening-hour.opening-hour').findMany({
    where: {
      mode: { $in: expectedMode === 'booking' ? ['booking', 'restaurant'] : expectedMode === 'order' ? ['order', 'takeaway'] : ['delivery'] },
      day,
      open: { $lte: timeNum },
      close: { $gte: timeNum },
      ...(restaurantId ? { restaurant: { id: restaurantId } } : {}),
    },
    limit: 1,
  }) as Array<{ id: number }> | []

  if (oh) data.openingHour = oh.id
}

// ─────────────────────────────────────────────────────────────────────────────

function emitBookingsChanged(result: any) {
  const io = (strapi as any).io
  if (io) io.emit('bookings:changed', { date: result?.date })
}

function emitBookingNew(result: any) {
  const io = (strapi as any).io
  if (!io || !result) return
  io.emit('booking:new', {
    guestName: result.guest?.name ?? 'Guest',
    date: result.date,
    time: result.time,
    people: result.people,
    documentId: result.documentId,
  })
}

async function emitOrderApproved(result: any) {
  const io = (strapi as any).io
  if (!io || !result?.documentId) return
  const booking = await getBookingNotificationSnapshot(result.documentId)
  if (!booking) return
  io.emit('booking:approved', {
    documentId: booking.documentId,
    estimatedReadyMinutes: booking.estimatedReadyMinutes ?? null,
    estimatedReadyAt: getEstimatedReadyAt(booking),
    restaurantName: booking.restaurant?.name ?? null,
  })
}

async function emitOrderDeclined(result: any) {
  const io = (strapi as any).io
  if (!io || !result?.documentId) return
  const booking = await getBookingNotificationSnapshot(result.documentId)
  if (!booking) return
  io.emit('booking:declined', { documentId: booking.documentId })
}

async function getBookingNotificationSnapshot(documentId: string) {
  try {
    return await (strapi as any).documents('api::booking.booking').findOne({
      documentId,
      fields: ['documentId', 'status', 'source', 'date', 'time', 'dateTime', 'estimatedReadyMinutes', 'updatedAt', 'metadata'],
      populate: {
        restaurant: { fields: ['name', 'timezoneId'] },
      },
    })
  } catch {
    return null
  }
}

async function getRestaurantDocumentIdForBooking(result: any) {
  const restaurantRef = result?.restaurant

  if (typeof restaurantRef === 'string') return restaurantRef
  if (restaurantRef?.documentId) return restaurantRef.documentId

  if (!result?.documentId) return null

  const booking = await (strapi as any).documents('api::booking.booking').findOne({
    documentId: result.documentId,
    populate: {
      restaurant: {
        fields: ['documentId'],
      },
    },
  })

  return booking?.restaurant?.documentId ?? null
}

async function broadcastReceiverEvent(result: any, type: 'booking:new' | 'bookings:changed') {
  const broadcast = (strapi as any).broadcastReceiverEvent as
    | ((restaurantDocumentId: string, payload: Record<string, unknown>) => void)
    | undefined

  if (!broadcast || !result?.documentId) return

  const restaurantDocumentId = await getRestaurantDocumentIdForBooking(result)
  if (!restaurantDocumentId) return

  broadcast(restaurantDocumentId, {
    type,
    bookingDocumentId: result.documentId,
    restaurantDocumentId,
    date: result.date,
    time: result.time,
    source: result.source,
    bookingKind: getBookingKind(result),
    fulfillmentMethod: getFulfillmentMethod(result),
  })
}

async function triggerRebuild(result: any) {
  if (!result?.date) return
  const restaurantId: number | undefined =
    typeof result.restaurant === 'object'
      ? result.restaurant?.id
      : result.restaurant
  if (!restaurantId) return
  try {
    await rebuildDayLayouts(strapi, result.date, restaurantId)
  } catch (err) {
    strapi.log.error('[rebuildDayLayouts] failed:', err)
  }
}

export default {
  async beforeCreate(event: any) {
    const { data } = event.params
    computeDateTimes(data)
    await resolveOpeningHour(data)

    // ── Plan enforcement ─────────────────────────────────────────────────────
    // Skip limit checks for customer-page (enforced there) and SheAnswers bookings
    const source = data.source as string | undefined
    if (source !== 'website' && source !== 'she_answers') {
      const restaurantRef = data.restaurant
      const restaurantDocumentId: string | undefined =
        typeof restaurantRef === 'string' ? restaurantRef : undefined

      if (restaurantDocumentId) {
        const restaurantRecord = await (strapi as any)
          .documents('api::restaurant.restaurant')
          .findOne({ documentId: restaurantDocumentId, fields: ['plan'] })

        if (restaurantRecord) {
          const plan: Plan = restaurantRecord.plan ?? 'free'
          const limits = PLAN_LIMITS[plan]
          if (limits.monthlyManualBookings !== Infinity) {
            const { manual } = await getMonthlyBookingCounts(strapi as any, restaurantDocumentId)
            if (manual >= limits.monthlyManualBookings) {
              throw new Error(
                `Monthly manual booking limit reached (${limits.monthlyManualBookings}). Upgrade your plan to add more bookings.`,
              )
            }
          }
        }
      }
    }
  },

  async beforeUpdate(event: any) {
    const { data } = event.params
    const existing = await strapi.documents('api::booking.booking').findOne({
      documentId: event.params.where.documentId,
      fields: ['status', 'date', 'time', 'duration', 'metadata'],
    })

    // Re-compute if date or time is being updated
    if (data.date || data.time || data.duration) {
      // Need full current record to fill in any missing fields
      if (existing) {
        data.date = data.date ?? existing.date
        data.time = data.time ?? existing.time
        data.duration = data.duration ?? existing.duration
      }
      computeDateTimes(data)
      await resolveOpeningHour(data)
    }

    // Capture previous status so afterUpdate can detect transitions
    if (data.status) {
      event.state.previousStatus = existing?.status
      data.metadata = getPreviousStatusMetadata(existing, data.status)
    }
  },

  async afterCreate(event: any) {
    emitBookingsChanged(event.result)
    emitBookingNew(event.result)
    await broadcastReceiverEvent(event.result, 'booking:new')
    await triggerRebuild(event.result)

    // Notify mobile receiver devices via Expo Push
    if (event.result?.documentId) {
      await dispatchPushForNewBooking(event.result.documentId)
      if (isOrderBooking(event.result)) {
        await recordReadyTimeSmsWaitingForApproval({
          orderDocumentId: event.result.documentId,
          contentTypeUid: 'api::booking.booking',
        })
      }
    }

    // Auto-create POS order for walk-in bookings created directly with arrived/seated status
    const status = event.result?.status
    if (status === 'arrived' || status === 'seated') {
      await createPOSOrderFromBooking(event.result.documentId)
    }
  },

  async afterUpdate(event: any) {
    await triggerRebuild(event.result)
    emitBookingsChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')

    // POS order automation on status transitions
    const newStatus = event.result?.status
    const prevStatus = event.state?.previousStatus
    if (newStatus && prevStatus && newStatus !== prevStatus) {
      const ARRIVED = ['arrived', 'seated']
      const VOID    = ['no_show', 'canceled']
      if (ARRIVED.includes(newStatus) && !ARRIVED.includes(prevStatus)) {
        await createPOSOrderFromBooking(event.result.documentId)
      } else if (VOID.includes(newStatus)) {
        await voidBookingPOSOrders(event.result.documentId)
      }

      // Customer-page notifications for collection orders
      const bookingSnapshot = await getBookingNotificationSnapshot(event.result.documentId)
      const isCollection = isOrderBooking(bookingSnapshot)
      if (isCollection) {
        if (prevStatus === 'request' && newStatus === 'approved') {
          await emitOrderApproved(bookingSnapshot)
        } else if (newStatus === 'canceled') {
          await emitOrderDeclined(bookingSnapshot)
        }
      }
    }

    if (event.result?.documentId && newStatus === 'approved') {
      const bookingSnapshot = await getBookingNotificationSnapshot(event.result.documentId)
      if (isOrderBooking(bookingSnapshot)) {
        await sendReadyTimeSmsForApprovedOrder({
          orderDocumentId: event.result.documentId,
          contentTypeUid: 'api::booking.booking',
        })
      }
    }
  },

  async afterDelete(event: any) {
    await triggerRebuild(event.result)
    emitBookingsChanged(event.result)
    await broadcastReceiverEvent(event.result, 'bookings:changed')
  },
}
