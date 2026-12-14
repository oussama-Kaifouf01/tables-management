import test from 'node:test'
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import knex from 'knex'
import { receiverNumbers } from '../src/services/receiverNumbering'
import receiver from '../src/api/order-receiver/controllers/order-receiver'

test('receiver endpoints reject anonymous access, foreign devices and missing cashier permissions', async () => {
  const previous = (globalThis as any).strapi
  let requestedFilters: any
  let writes = 0
  ;(globalThis as any).strapi = { documents: (uid: string) => ({
    findMany: async ({ filters }: any) => {
      if (uid.includes('restaurant.restaurant')) return [{ documentId: 'owned-restaurant' }]
      requestedFilters = filters
      return filters.documentId === 'foreign-device' ? [] : [{ documentId: 'owned-device', status: 'active' }]
    }, update: async () => { writes++ },
  }) }
  const context = (body: any, state: any) => {
    const ctx: any = { state, request: { body }, query: {}, status: 200 }
    for (const [name, status] of Object.entries({ unauthorized: 401, forbidden: 403, badRequest: 400 })) ctx[name] = () => { ctx.status = status }
    return ctx
  }
  try {
    const anonymous = context({}, {})
    await receiver.endDay(anonymous)
    assert.equal(anonymous.status, 401)
    const foreign = context({ deviceId: 'foreign-device' }, { user: { id: 1 } })
    await receiver.printer(foreign)
    assert.equal(foreign.status, 400)
    assert.equal(requestedFilters.restaurant.documentId, 'owned-restaurant')
    const denied = context({}, { user: { id: 1 }, posDevice: { documentId: 'owned-device', restaurantId: 'owned-restaurant', posType: 'order_receiver', cashierPermissions: [] } })
    await receiver.endDay(denied)
    assert.equal(denied.status, 403)
    await receiver.printer(denied)
    assert.equal(denied.status, 403)
    assert.equal(writes, 0)
  } finally { (globalThis as any).strapi = previous }
})

test('receiver numbers persist, isolate restaurants, serialize callers and reset without renumbering history', async () => {
  const sql = knex({ client: 'better-sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true, pool: { min: 1, max: 1 } })
  const context = new AsyncLocalStorage<any>()
  await sql.schema.createTable('receiver_states', t => {
    t.increments('id'); t.string('document_id'); t.string('restaurant_key').unique(); t.string('session_key'); t.integer('counter')
    t.dateTime('opened_at'); t.dateTime('closed_at'); t.dateTime('created_at'); t.dateTime('updated_at')
  })
  await sql.schema.createTable('tickets', t => { t.string('orderKey').unique(); t.string('restaurantKey'); t.string('sessionKey'); t.integer('number') })
  const previous = (globalThis as any).strapi
  ;(globalThis as any).strapi = {
    db: { metadata: { get: () => ({ tableName: 'receiver_states' }) }, transaction: (fn: any) => sql.transaction(trx => context.run(trx, () => fn({ trx }))) },
    documents: () => ({
      findMany: ({ filters }: any) => context.getStore()('tickets').where({ restaurantKey: filters.restaurantKey }).whereIn('orderKey', filters.orderKey.$in),
      create: async ({ data }: any) => { await context.getStore()('tickets').insert(data); return data },
    }),
  }
  try {
    const results = await Promise.all([receiverNumbers('restaurant-a', ['a1', 'a2']), receiverNumbers('restaurant-a', ['a1', 'a2'])])
    assert.deepEqual(results[0].assignments, { a1: 1, a2: 2 })
    assert.deepEqual(results[1].assignments, { a1: 1, a2: 2 })
    assert.equal((await receiverNumbers('restaurant-b', ['b1'])).assignments.b1, 1)
    assert.equal((await receiverNumbers('restaurant-a', [], true)).counter, 0)
    const next = await receiverNumbers('restaurant-a', ['a1', 'a2', 'a3'])
    assert.deepEqual(next.assignments, { a1: 1, a2: 2, a3: 1 })
    assert.equal(next.counter, 1)
    assert.equal((await receiverNumbers('restaurant-a', ['a2'])).assignments.a2, 2)
  } finally { (globalThis as any).strapi = previous; await sql.destroy() }
})

test('concurrent cloud submissions enqueue once and stale receiver transitions are rejected', async () => {
  const sql = knex({ client: 'better-sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true, pool: { min: 1, max: 1 } })
  await sql.schema.createTable('receiver_states', t => {
    t.increments('id'); t.string('document_id'); t.string('restaurant_key').unique(); t.string('session_key'); t.integer('counter')
    t.dateTime('opened_at'); t.dateTime('closed_at'); t.dateTime('created_at'); t.dateTime('updated_at')
  })
  const jobs: any[] = []
  const order = { documentId: 'order', restaurant: { documentId: 'restaurant' }, status: 'request', fulfillmentMethod: 'pickup' }
  const previous = (globalThis as any).strapi
  ;(globalThis as any).strapi = {
    db: { metadata: { get: () => ({ tableName: 'receiver_states' }) }, transaction: (fn: any) => sql.transaction(trx => fn({ trx })) },
    documents: (uid: string) => {
      if (uid === 'api::restaurant.restaurant') return { findMany: async () => [{ documentId: 'restaurant' }] }
      if (uid === 'api::pos-device.pos-device') return { findMany: async () => [{ documentId: 'device', status: 'active', printerConfig: { serialNumber: 'TEST-SERIAL', enabled: true } }] }
      if (uid === 'api::customer-order.customer-order') return {
        findOne: async ({ documentId }: any) => documentId === 'order' ? order : { restaurant: { documentId: 'another-restaurant' } },
        update: async ({ data }: any) => Object.assign(order, data),
      }
      return { findMany: async ({ filters }: any) => jobs.filter(j => j.orderId === filters.orderId && j.msn === filters.msn), create: async ({ data }: any) => { const job = { ...data, documentId: `job-${jobs.length}` }; jobs.push(job); return job } }
    },
  }
  const context = (body: any) => {
    const ctx: any = { state: { user: { id: 1 } }, request: { body: { deviceId: 'device', ...body } }, query: {}, status: 200 }
    ctx.send = (response: any) => { ctx.response = response }
    for (const [name, status] of Object.entries({ forbidden: 403, badRequest: 400, conflict: 409 })) ctx[name] = () => { ctx.status = status }
    return ctx
  }
  try {
    const first = context({ text: 'TEST', requestKey: 'same-ticket', orderId: 'order' })
    const second = context({ text: 'TEST', requestKey: 'same-ticket', orderId: 'order' })
    await Promise.all([receiver.print(first), receiver.print(second)])
    assert.equal(jobs.length, 1)
    assert.equal(first.response.data.documentId, second.response.data.documentId)
    assert.equal(first.response.data.status, 'pending')
    const foreign = context({ text: 'TEST', requestKey: 'foreign', orderId: 'foreign' })
    await receiver.print(foreign)
    assert.equal(foreign.status, 403)
    assert.equal(jobs.length, 1)
    const a = context({ orderId: 'order', expectedStatus: 'request', status: 'approved', date: '2026-12-14', time: '20:30', estimatedReadyMinutes: 30 })
    const b = context({ ...a.request.body })
    await Promise.all([receiver.transition(a), receiver.transition(b)])
    assert.deepEqual([a.status, b.status].sort(), [200, 409])
    const illegal = context({ orderId: 'order', expectedStatus: 'approved', status: 'left' })
    await receiver.transition(illegal)
    assert.equal(illegal.status, 409)
  } finally { (globalThis as any).strapi = previous; await sql.destroy() }
})
