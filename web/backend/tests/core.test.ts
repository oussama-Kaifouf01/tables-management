import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'

import {
  getBookingKind,
  getFulfillmentMethod,
  getOriginChannel,
  isDeliveryBooking,
} from '../src/utils/bookingSemantics'
import { getEffectiveAsapAvailability, isAsapScheduleOpenNow } from '../src/utils/asapAvailability'
import { getMonthlyBookingCounts, PLAN_LIMITS } from '../src/utils/planLimits'
import { buildReadyTimeSmsMessage, resolveReadyTimeSmsSender } from '../src/services/twilioSmsDiagnostics'
import { findDeliveryZone, getDeliveryZones } from '../src/utils/deliveryZones'
import { getDeliveryDistanceMinimumOrder } from '../src/utils/deliveryDistanceMinimums'
import { calculateDistanceDeliveryFee } from '../src/utils/deliveryFee'
import { matchDeliveryStreetEntries, resolveDeliveryLocality, type DeliveryStreetEntry } from '../src/services/deliveryStreetRegistry'
import deliveryStreetSeed from '../src/data/altrocheimpastoDeliveryStreets.json'
import { buildAgentTemplatePayload } from '../src/services/sheAnswersTemplate'
import { buildSheAnswersServerTools, toElevenLabsWebhookTools } from '../src/services/sheAnswersTools'
import {
  fromStripeMinorUnits,
  getRestaurantStripeConfig,
  getStripeMode,
  stripeAccountRestaurantFields,
  toStripeMinorUnits,
  verifyStripeWebhookSignature,
} from '../src/services/stripeConnect'

test('Stripe environment selection maps sandbox and production to separate API modes', () => {
  assert.equal(getStripeMode('sandbox'), 'test')
  assert.equal(getStripeMode('production'), 'live')
})

test('Stripe sandbox uses the shared platform account without tenant onboarding', () => {
  const previous = {
    secret: process.env.STRIPE_TEST_SECRET_KEY,
    publishable: process.env.STRIPE_TEST_PUBLISHABLE_KEY,
    webhook: process.env.STRIPE_TEST_WEBHOOK_SECRET,
  }
  process.env.STRIPE_TEST_SECRET_KEY = 'sk_test_shared'
  process.env.STRIPE_TEST_PUBLISHABLE_KEY = 'pk_test_shared'
  process.env.STRIPE_TEST_WEBHOOK_SECRET = 'whsec_shared'
  try {
    const config = getRestaurantStripeConfig({
      onlinePaymentsEnabled: true,
      stripeEnvironment: 'sandbox',
    })
    assert.equal(config.usesSharedSandbox, true)
    assert.equal(config.accountConnected, true)
    assert.equal(config.accountStatus, 'connected')
    assert.equal(config.configured, true)
    assert.equal(config.accountId, '')
  } finally {
    if (previous.secret === undefined) delete process.env.STRIPE_TEST_SECRET_KEY
    else process.env.STRIPE_TEST_SECRET_KEY = previous.secret
    if (previous.publishable === undefined) delete process.env.STRIPE_TEST_PUBLISHABLE_KEY
    else process.env.STRIPE_TEST_PUBLISHABLE_KEY = previous.publishable
    if (previous.webhook === undefined) delete process.env.STRIPE_TEST_WEBHOOK_SECRET
    else process.env.STRIPE_TEST_WEBHOOK_SECRET = previous.webhook
  }
})

test('Stripe direct mode uses only the restaurant credentials', () => {
  const restaurant = {
    onlinePaymentsEnabled: true,
    stripeEnvironment: 'production',
    stripeCredentialMode: 'direct',
    stripeLivePublishableKey: 'pk_live_restaurant',
    stripeLiveSecretKey: 'sk_live_restaurant',
    stripeLiveWebhookSecret: 'whsec_restaurant',
  }
  const config = getRestaurantStripeConfig(restaurant)
  assert.equal(config.credentialMode, 'direct')
  assert.equal(config.usesSharedSandbox, false)
  assert.equal(config.accountConnected, true)
  assert.equal(config.webhookConfigured, true)
  assert.equal(config.configured, true)
})

test('Stripe Accounts v2 state maps active card payments and requirements', () => {
  const fields = stripeAccountRestaurantFields({
    identity: { country: 'ie' },
    configuration: { merchant: { capabilities: { card_payments: { status: 'active' } } } },
    requirements: { entries: [] },
  }, 'live')
  assert.equal(fields.stripeLiveAccountCountry, 'IE')
  assert.equal(fields.stripeLiveChargesEnabled, true)
  assert.equal(fields.stripeLiveDetailsSubmitted, true)
  assert.equal(fields.stripeLiveVerificationRequired, false)
})

test('Stripe amounts use the correct minor-unit scale', () => {
  assert.equal(toStripeMinorUnits(12.34, 'EUR'), 1234)
  assert.equal(fromStripeMinorUnits(1234, 'eur'), 12.34)
  assert.equal(toStripeMinorUnits(1234, 'JPY'), 1234)
  assert.equal(fromStripeMinorUnits(1234, 'jpy'), 1234)
})

test('Stripe webhook signatures are verified against the raw body and timestamp', () => {
  const originalSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET
  const secret = 'whsec_test_for_unit_test_only'
  const payload = JSON.stringify({ id: 'evt_test_123', type: 'payment_intent.succeeded' })
  const now = 1_730_000_000_000
  const timestamp = Math.floor(now / 1000)
  const digest = createHmac('sha256', secret).update(`${timestamp}.${payload}`, 'utf8').digest('hex')

  process.env.STRIPE_TEST_WEBHOOK_SECRET = secret
  try {
    assert.deepEqual(
      verifyStripeWebhookSignature(Buffer.from(payload), `t=${timestamp},v1=${digest}`, 'test', now),
      { id: 'evt_test_123', type: 'payment_intent.succeeded' },
    )
    assert.throws(
      () => verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${'0'.repeat(64)}`, 'test', now),
      /Invalid Stripe webhook signature/,
    )
    assert.throws(
      () => verifyStripeWebhookSignature(payload, `t=${timestamp - 301},v1=${digest}`, 'test', now),
      /Invalid or expired Stripe webhook signature/,
    )
  } finally {
    if (originalSecret === undefined) delete process.env.STRIPE_TEST_WEBHOOK_SECRET
    else process.env.STRIPE_TEST_WEBHOOK_SECRET = originalSecret
  }
})

test('L\'Amalfitana delivery zones use the supplied fees and accept the unclear town spellings', () => {
  const zones = getDeliveryZones({ slug: 'lamalfitana' })
  assert.equal(zones.length, 13)
  assert.ok(zones.every((zone) => zone.minimumOrder == null))
  assert.equal(findDeliveryZone(zones, { town: 'Polcraine' })?.deliveryFee, 1.5)
  assert.equal(findDeliveryZone(zones, { town: 'Carriano del Colle' })?.town, 'Capriano del Colle')
  assert.equal(findDeliveryZone(zones, { town: 'Formaci' })?.town, 'Fornaci')
  assert.equal(findDeliveryZone(zones, { town: 'VILLAGGIO SERENO' })?.deliveryFee, 3)
})

test('Altro Che Impasto minimum order follows delivery-distance boundaries', () => {
  const restaurant = { slug: 'altrocheimpasto' }
  const cases: Array<[number, number | null]> = [
    [0, 12], [3, 12], [3.01, 18], [3.5, 18], [3.51, 20], [5, 20],
    [5.01, 30], [5.5, 30], [5.51, 50], [7, 50], [7.01, 70], [10, 70], [10.01, null],
  ]
  for (const [distanceKm, expected] of cases) {
    assert.equal(getDeliveryDistanceMinimumOrder(restaurant, distanceKm), expected, `${distanceKm} km`)
  }
})

test('started delivery kilometres are charged in full with the minimum fee', () => {
  const fee = (distanceKm: number) => calculateDistanceDeliveryFee({
    distanceKm, ratePerKm: 1, minimumFee: 4, roundingMode: 'ceil_distance',
  })
  assert.equal(fee(0.1), 4)
  assert.equal(fee(4), 4)
  assert.equal(fee(4.01), 5)
  assert.equal(fee(5.2), 6)
  assert.equal(fee(5.37), 6)
  assert.equal(fee(6), 6)
})

test('Altro street list matches articles, comune, and small spelling differences safely', () => {
  const entries: DeliveryStreetEntry[] = (deliveryStreetSeed as any[]).map((row) => ({
    street: row.street,
    comune: row.comune,
    latitude: row.lat,
    longitude: row.lon,
    otherNames: String(row.other_names ?? '').split(';').filter(Boolean),
  }))
  const match = (street: string, town: string) => matchDeliveryStreetEntries(entries, street, town)
  const begonie = match('Via delle Begonie', 'Campo Jemini')
  assert.equal(begonie.status, 'unique')
  if (begonie.status === 'unique') {
    assert.equal(begonie.match.street, 'Via delle Begonie')
    assert.equal(begonie.match.comune, 'Pomezia')
  }

  const albicocchi = match('Via degli Albicocchi', 'Ardea')
  assert.equal(albicocchi.status, 'unique')
  const typo = match('Via degli Albicoci', 'Ardea')
  assert.equal(typo.status, 'unique')

  const duplicateInAprilia = match('Via dei Rutuli', 'Aprilia')
  assert.equal(duplicateInAprilia.status, 'unique')
  if (duplicateInAprilia.status === 'unique') assert.equal(duplicateInAprilia.match.comune, 'Aprilia')
  const crater = match('Via del Cratere Ipparco', 'Ardea')
  assert.equal(crater.status, 'unique')
  if (crater.status === 'unique') assert.equal(crater.match.street, 'Vicolo del Cratere Ipparco')
  const ambiguousComune = match('Via dei Rutuli', '')
  assert.equal(ambiguousComune.status, 'ambiguous')
  if (ambiguousComune.status === 'ambiguous') assert.equal(ambiguousComune.alternatives.length, 2)
  const monza = match('Via Monza', 'Ardea')
  assert.equal(monza.status, 'unique')
  if (monza.status === 'unique') assert.equal(monza.match.street, 'Via Monza')
  const tirino = match('Via Tirino', 'Ardea')
  assert.equal(tirino.status, 'unique')
  if (tirino.status === 'unique') assert.equal(tirino.match.street, 'Via Tirino')
  const laurentina = match('Via Laurentina', 'Ardea')
  assert.equal(laurentina.status, 'unique')
  if (laurentina.status === 'unique') assert.equal(laurentina.match.street, 'Via Laurentina')

  const wrongComune = match('Via delle Begonie', 'Ardea')
  assert.equal(wrongComune.status, 'none')
  const areaName = match('Via delle Begonie', 'Nuova Florida')
  assert.equal(areaName.status, 'unique')
  if (areaName.status === 'unique') assert.equal(areaName.match.comune, 'Pomezia')
  const nuovaFloridaPini = match('Via dei Pini', 'Nuova Florida')
  assert.equal(nuovaFloridaPini.status, 'unique')
  if (nuovaFloridaPini.status === 'unique') assert.equal(nuovaFloridaPini.match.comune, 'Pomezia')
  assert.equal(match('Via Roma', 'Anzio').status, 'none')
  const fossignano = match('Via dei Cigni', 'Fossignano')
  assert.equal(fossignano.status, 'unique')
  if (fossignano.status === 'unique') assert.equal(fossignano.match.comune, 'Aprilia')
  assert.deepEqual(resolveDeliveryLocality('Torvaianica'), { comune: 'pomezia', communes: ['pomezia'], area: 'Torvaianica', recognized: true })
  assert.deepEqual(resolveDeliveryLocality('Nuova Florida'), { comune: 'ardea', communes: ['ardea', 'pomezia'], area: 'Nuova Florida', recognized: true })
  assert.equal(match('Via totalmente inesistente', 'Ardea').status, 'none')
})

test('Italian alphanumeric sender IDs are selected only for Italian recipients', () => {
  assert.equal(resolveReadyTimeSmsSender({ slug: 'lamalfitana' }, '+39 030 123 4567'), 'Amalfitana')
  assert.equal(resolveReadyTimeSmsSender({ slug: 'da-ciro' }, '+390301234567'), 'Da Ciro')
  assert.equal(resolveReadyTimeSmsSender({ slug: 'la-bella-napoli' }, '+390811234567'), 'BellaNapoli')
  assert.equal(resolveReadyTimeSmsSender({ slug: 'lamalfitana', readyTimeSmsFromNumber: '+15550001111' }, '+1 555 123 4567'), '+15550001111')
})

test('booking kind uses explicit metadata before the legacy collection source', () => {
  assert.equal(getBookingKind({ source: 'collection' }), 'order')
  assert.equal(getBookingKind({ source: 'collection', metadata: { bookingKind: 'reservation' } }), 'reservation')
  assert.equal(getBookingKind({ metadata: JSON.stringify({ bookingKind: 'order' }) }), 'order')
  assert.equal(getBookingKind({ metadata: '{invalid json' }), 'reservation')
  assert.equal(getBookingKind(null), 'reservation')
})

test('fulfillment method defaults orders to pickup and reservations to dine-in', () => {
  assert.equal(getFulfillmentMethod({ source: 'collection' }), 'pickup')
  assert.equal(getFulfillmentMethod({ metadata: { bookingKind: 'order', fulfillmentMethod: 'delivery' } }), 'delivery')
  assert.equal(getFulfillmentMethod({ metadata: { bookingKind: 'order', fulfillmentMethod: 'collection' } }), 'pickup')
  assert.equal(getFulfillmentMethod({ metadata: { bookingKind: 'reservation', fulfillmentMethod: 'delivery' } }), 'dine_in')
  assert.equal(isDeliveryBooking({ metadata: { bookingKind: 'order', fulfillmentMethod: 'delivery' } }), true)
})

test('origin channel prefers trimmed metadata and ignores the collection transport source', () => {
  assert.equal(getOriginChannel({ source: 'website', metadata: { originChannel: '  instagram  ' } }), 'instagram')
  assert.equal(getOriginChannel({ source: 'phone' }), 'phone')
  assert.equal(getOriginChannel({ source: 'collection' }), null)
  assert.equal(getOriginChannel({}), null)
})

test('plan limits keep free features capped and paid POS enabled', () => {
  assert.equal(PLAN_LIMITS.free.monthlyManualBookings, 100)
  assert.equal(PLAN_LIMITS.free.monthlyCustomerPageBookings, 50)
  assert.equal(PLAN_LIMITS.free.posEnabled, false)
  assert.equal(PLAN_LIMITS.pro.monthlyManualBookings, Infinity)
  assert.equal(PLAN_LIMITS.pro.posEnabled, true)
  assert.equal(PLAN_LIMITS.enterprise.sheAnswersMonthlyCallCap, Infinity)
})

test('monthly request counts split website traffic and exclude SheAnswers calls', async () => {
  const calls: Array<{ uid: string; query: any }> = []
  const records: Record<string, Array<{ source?: string }>> = {
    'api::booking.booking': [
      { source: 'phone' },
      { source: 'website' },
      { source: 'she_answers' },
      {},
    ],
    'api::customer-order.customer-order': [
      { source: 'website' },
      { source: 'manual' },
      { source: 'she_answers' },
    ],
  }
  const strapi = {
    documents(uid: string) {
      return {
        async findMany(query: any) {
          calls.push({ uid, query })
          return records[uid]
        },
      }
    },
  }

  const counts = await getMonthlyBookingCounts(strapi, 'restaurant-1')

  assert.deepEqual(counts, { manual: 3, customerPage: 2 })
  assert.equal(calls.length, 2)
  for (const { query } of calls) {
    assert.deepEqual(query.filters.restaurant.documentId, { $eq: 'restaurant-1' })
    assert.deepEqual(query.filters.status, { $notIn: ['canceled'] })
    assert.equal(query.pagination.pageSize, 10000)
  }
})

test('ASAP schedule respects local weekday, opening boundary, and schedule mode', () => {
  const mondayMorning = new Date('2026-06-01T10:00:00.000Z')
  const hours = [{ day: 1, open: 900, close: 1100, mode: 'order', special: false }]

  assert.equal(isAsapScheduleOpenNow(hours, 'UTC', 'order', mondayMorning), true)
  assert.equal(isAsapScheduleOpenNow(hours, 'UTC', 'order', new Date('2026-06-01T11:00:00.000Z')), false)
  assert.equal(isAsapScheduleOpenNow([{ ...hours[0], mode: 'takeaway' }], 'UTC', 'order', mondayMorning), true)
})

test('ASAP schedule carries an overnight opening into the next weekday', () => {
  const tuesdayEarlyMorning = new Date('2026-06-02T01:00:00.000Z')
  const mondayOvernight = [{ day: 1, open: 2200, close: 200, mode: 'order', special: false }]

  assert.equal(isAsapScheduleOpenNow(mondayOvernight, 'UTC', 'order', tuesdayEarlyMorning), true)
})

test('manual ASAP overrides turn off immediately and expire back to the schedule', () => {
  const now = new Date('2026-06-01T12:00:00.000Z')
  const restaurant = { timezoneId: 'UTC', asapAvailabilityMode: 'manual_off' }
  const hours = [{ day: 1, open: 900, close: 1700, mode: 'order', special: false }]

  assert.deepEqual(getEffectiveAsapAvailability(restaurant, hours, now), {
    acceptAsapOrders: false,
    asapAvailabilityMode: 'manual_off',
    asapManualUntil: null,
    asapScheduleOpen: true,
    asapManualExpiredToday: false,
  })

  const expired = getEffectiveAsapAvailability(
    { timezoneId: 'UTC', asapAvailabilityMode: 'manual_on', asapManualUntil: '2026-06-01T11:00:00.000Z' },
    hours,
    now,
  )
  assert.equal(expired.acceptAsapOrders, false)
  assert.equal(expired.asapAvailabilityMode, 'schedule')
  assert.equal(expired.asapManualExpiredToday, true)
})

test('Italian restaurant ready-time SMS includes the ready time and contact number', () => {
  const daSando = { slug: 'da-sando', name: 'Pizzeria da Sando', phone: '0300000000' }

  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-1',
    estimatedReadyMinutes: 20,
    fulfillmentMethod: 'delivery',
    restaurant: daSando,
  }), 'Il tuo ordine da Pizzeria da Sando \u00e8 stato accettato. Pronto tra 20 minuti. Per informazioni: 0300000000.')

  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-2',
    estimatedReadyMinutes: 1,
    fulfillmentMethod: 'pickup',
    restaurant: daSando,
  }), 'Il tuo ordine da Pizzeria da Sando \u00e8 stato accettato. Pronto tra 1 minuto. Per informazioni: 0300000000.')
})

test('Italian scheduled ready-time SMS formats the date in Italian', () => {
  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-3',
    date: '2026-10-29',
    time: '19:30',
    fulfillmentMethod: 'pickup',
    restaurant: { slug: 'da-sando', name: 'Pizzeria da Sando', timezoneId: 'Europe/Rome', phone: '0300000000' },
  }), 'Il tuo ordine da Pizzeria da Sando \u00e8 stato accettato. Pronto gioved\u00ec 29 ottobre 2026 alle 19:30. Per informazioni: 0300000000.')
})

test('Italian restaurants receive Italian ready-time SMS', () => {
  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-4',
    estimatedReadyMinutes: 15,
    fulfillmentMethod: 'pickup',
    restaurant: { slug: 'lamalfitana', name: "L'Amalfitana", phone: '0300000001' },
  }), "Il tuo ordine da L'Amalfitana \u00e8 stato accettato. Pronto tra 15 minuti. Per informazioni: 0300000001.")

  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-5',
    estimatedReadyMinutes: 15,
    fulfillmentMethod: 'delivery',
    restaurant: { slug: 'da-ciro', name: 'Da Ciro' },
  }), 'Il tuo ordine da Da Ciro \u00e8 stato accettato. Pronto tra 15 minuti.')

  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-6',
    estimatedReadyMinutes: 25,
    fulfillmentMethod: 'pickup',
    restaurant: { slug: 'la-bella-napoli', name: 'La Bella Napoli', phone: '0810000000' },
  }), 'Il tuo ordine da La Bella Napoli \u00e8 stato accettato. Pronto tra 25 minuti. Per informazioni: 0810000000.')
})

test('ready-time SMS for other restaurants keeps the English default', () => {
  assert.equal(buildReadyTimeSmsMessage({
    documentId: 'order-4',
    estimatedReadyMinutes: 20,
    fulfillmentMethod: 'delivery',
    restaurant: { slug: 'other-restaurant', name: 'Example Restaurant' },
  }), 'Your order from Example Restaurant has been accepted. It will be ready for delivery in 20 minutes.')
})

test('SheAnswers provisioning binds tools to one restaurant and keeps template context isolated', () => {
  const serverTools = buildSheAnswersServerTools('https://api.sheanswers.com', 'pizzeria-daiu', {
    allowBookings: false,
    allowOrders: true,
  })
  const webhookTools = toElevenLabsWebhookTools(serverTools)

  assert.deepEqual(webhookTools.map((tool) => tool.name).sort(), [
    'check_order_availability',
    'check_order_settings',
    'create_order',
    'get_menu',
    'lookup_customer',
    'validate_address',
  ])
  for (const tool of webhookTools) {
    const properties = (tool.api_schema.request_body_schema?.properties
      ?? tool.api_schema.query_params_schema?.properties) as any
    const slug = properties.slug ?? properties.restaurantSlug
    assert.equal(slug.constant_value, 'pizzeria-daiu')
  }

  const payload = buildAgentTemplatePayload({
    name: 'Pizzeria Daiù',
    slug: 'pizzeria-daiu',
    languageCode: 'it',
    timezoneId: 'Europe/Rome',
    phone: '+39 328 081 0500',
    systemPrompt: 'Only use this restaurant configuration.',
    knowledgeText: 'Menu: Pizza Daiù.',
  }, ['tool-1']) as any

  assert.equal(payload.name, 'Pizzeria Daiù — SheAnswers')
  assert.equal(payload.conversation_config.agent.language, 'it')
  assert.equal(payload.conversation_config.agent.prompt.timezone, 'Europe/Rome')
  assert.deepEqual(payload.conversation_config.agent.prompt.tool_ids, ['tool-1'])
  assert.equal(
    payload.conversation_config.agent.prompt.built_in_tools.transfer_to_number.params.transfers[0].phone_number,
    '+393280810500',
  )
  const prompt = payload.conversation_config.agent.prompt.prompt
  assert.match(prompt, /Pizzeria Daiù/)
  assert.match(prompt, /Pizza Daiù/)
  assert.doesNotMatch(prompt, /L'Amalfitana|Poncarale|Folzano/)
})


test('scheduled delivery SMS preserves 19:00 despite a legacy 35-minute estimate', () => {
  const order = {
    documentId: 'scheduled-delivery', date: '2026-11-10', time: '19:00',
    asap: false, fulfillmentMethod: 'delivery', estimatedReadyMinutes: 35,
    restaurant: { slug: 'lamalfitana', name: "L'Amalfitana", timezoneId: 'Europe/Rome' },
  }
  assert.match(buildReadyTimeSmsMessage(order)!, /alle 19:00/)
  assert.doesNotMatch(buildReadyTimeSmsMessage(order)!, /tra 35 minuti/)
  assert.match(buildReadyTimeSmsMessage({ ...order, time: '19:35' })!, /alle 19:35/)
  assert.match(buildReadyTimeSmsMessage({ ...order, asap: true })!, /tra 35 minuti/)
  assert.match(buildReadyTimeSmsMessage({ ...order, asap: undefined, metadata: { asap: false } })!, /alle 19:00/)
})

import { callerIdFromDetails, captureCallerIdentity, callerIdentityActivatedAt, matchesConversation } from '../src/services/sheAnswersCallerIdentity'

test('caller ID uses provider metadata, never spoken contacts or destination numbers', () => {
  assert.equal(callerIdFromDetails({ phoneNumber: '+390000000000', metadata: { phone_call: { external_number: '+391111111111', direction: 'inbound' } } }), '+391111111111')
  assert.equal(callerIdFromDetails({ metadata: { phone_call: { external_number: '+391111111111', direction: 'outbound' } } }), null)
  assert.equal(callerIdFromDetails({ metadata: { phone_call: { external_number: '+391111111111' } }, conversation_initiation_client_data: { dynamic_variables: { system__caller_id: 'anonymous' } } }), null)
  assert.equal(callerIdFromDetails({ guestPhone: '+392222222222' }), null)
})

test('order identity preserves a different contact number and rejects another restaurant call', async () => {
  const detail: any = { conversation_id: 'conv_test123456', agent_id: 'agent_one', metadata: { phone_call: { external_number: '+391111111111', direction: 'inbound' } } }
  const identity = await captureCallerIdentity('agent_one', detail.conversation_id, '+392222222222', async () => detail)
  assert.equal(identity.callerId, '+391111111111')
  assert.equal(identity.contactPhone, '+392222222222')
  assert.equal(identity.conversationId, detail.conversation_id)
  const rejected = await captureCallerIdentity('agent_two', detail.conversation_id, '+392222222222', async () => detail)
  assert.equal(rejected.callerId, null)
  assert.equal(rejected.conversationId, null)
  const unavailable = await captureCallerIdentity('agent_one', detail.conversation_id, '+392222222222', async () => { throw new Error('provider unavailable') })
  assert.equal(unavailable.status, 'pending')
  assert.equal(unavailable.callerId, null)
  assert.equal(unavailable.contactPhone, '+392222222222')
})

test('new overlapping calls link by exact conversation ID; historical matching stays unchanged', () => {
  const activatedAt = Date.parse('2026-12-05T12:00:00Z')
  const conversation = { conversation_id: 'conv_correct', start_time_unix_secs: activatedAt / 1000 + 60, call_duration_secs: 120 }
  const createdAt = new Date(activatedAt + 120000).toISOString()
  assert.equal(matchesConversation({ createdAt, metadata: { sheAnswersCall: { conversationId: 'conv_other' } } }, conversation, activatedAt), false)
  assert.equal(matchesConversation({ createdAt, metadata: { sheAnswersCall: { conversationId: 'conv_correct' } } }, conversation, activatedAt), true)
  assert.equal(matchesConversation({ createdAt }, conversation, activatedAt), false)
  assert.equal(matchesConversation({ createdAt }, conversation, activatedAt + 3600000), true)
})

test('activation date survives restarts and tool conversation IDs bypass the language model', async () => {
  let saved: string | undefined
  let writes = 0
  const strapi = { store: () => ({ get: async () => saved, set: async ({ value }: any) => { saved = value; writes++ } }) }
  assert.equal(await callerIdentityActivatedAt(strapi), await callerIdentityActivatedAt(strapi))
  assert.equal(writes, 1)
  const tools = toElevenLabsWebhookTools(buildSheAnswersServerTools('https://example.com', 'test', { allowOrders: true, allowBookings: true }))
  for (const name of ['create_order', 'create_booking']) {
    const tool = tools.find((tool) => tool.name === name)!
    assert.deepEqual(tool.api_schema.request_body_schema!.properties.conversationId, { type: 'string', dynamic_variable: 'system__conversation_id' })
  }
})

import { bindConversationId } from '../scripts/bind-sheanswers-conversation-id.mjs'

test('tool-only rollout preserves custom instructions and every unrelated tool setting', () => {
  const original = { type: 'webhook', name: 'create_order', description: 'Restaurant custom instructions', response_timeout_secs: 20, api_schema: { url: 'https://api.sheanswers.com/api/public/orders', method: 'POST', request_headers: { 'X-Custom': 'keep' }, request_body_schema: { type: 'object', required: ['guestPhone'], properties: { guestPhone: { type: 'string', description: 'Custom contact rule' } } } } }
  const patched = bindConversationId(original, 'https://api.sheanswers.com')
  assert.equal(patched.api_schema.request_body_schema.properties.conversationId.dynamic_variable, 'system__conversation_id')
  delete patched.api_schema.request_body_schema.properties.conversationId
  assert.deepEqual(patched, original)
  assert.equal(bindConversationId(original, 'https://other.example'), null)
})
