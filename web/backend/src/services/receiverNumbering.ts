import { randomUUID } from 'node:crypto';

// The database row lock serializes terminals and backend replicas. Numbering is
// independent of filters, polling order, browser storage and midnight.
export async function withReceiverLock<T>(restaurantKey: string, work: (state: any, trx: any, table: string) => Promise<T>): Promise<T> {
  return strapi.db.transaction(async ({ trx }) => {
    const table = strapi.db.metadata.get('api::receiver-state.receiver-state' as any).tableName;
    await trx(table).insert({ document_id: randomUUID().replace(/-/g, ''), restaurant_key: restaurantKey,
      session_key: randomUUID(), counter: 0, opened_at: new Date(), created_at: new Date(), updated_at: new Date() })
      .onConflict('restaurant_key').ignore();
    const state = await trx(table).where({ restaurant_key: restaurantKey }).forUpdate().first();
    return work(state, trx, table);
  });
}

export async function receiverNumbers(restaurantKey: string, orderKeys: string[], endDay = false) {
  return withReceiverLock(restaurantKey, async (state, trx, table) => {
    if (endDay) {
      await trx(table).where({ id: state.id }).update({ counter: 0, session_key: randomUUID(), closed_at: new Date(), opened_at: new Date(), updated_at: new Date() });
      return { counter: 0, assignments: {} };
    }
    const tickets = strapi.documents('api::receiver-ticket.receiver-ticket' as any);
    const existing = orderKeys.length ? await tickets.findMany({ filters: { restaurantKey, orderKey: { $in: orderKeys } }, limit: orderKeys.length }) : [];
    const assignments: Record<string, number> = Object.fromEntries(existing.map((row: any) => [row.orderKey, row.number]));
    let counter = Number(state.counter) || 0;
    for (const orderKey of orderKeys) {
      if (assignments[orderKey]) continue;
      counter += 1;
      await tickets.create({ data: { restaurantKey, orderKey, sessionKey: state.session_key, number: counter } as any });
      assignments[orderKey] = counter;
    }
    await trx(table).where({ id: state.id }).update({ counter, updated_at: new Date() });
    return { counter, assignments };
  });
}
