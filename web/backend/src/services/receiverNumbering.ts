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
    const ticketTable = strapi.db.metadata.get('api::receiver-ticket.receiver-ticket' as any).tableName;
    const existing = orderKeys.length
      ? await trx(ticketTable).whereIn('order_key', orderKeys).select(['order_key', 'restaurant_key', 'number'])
      : [];
    const assignments: Record<string, number> = Object.fromEntries(existing
      .filter((row: any) => row.restaurant_key === restaurantKey)
      .map((row: any) => [row.order_key, row.number]));
    let counter = Number(state.counter) || 0;
    for (const orderKey of orderKeys) {
      if (assignments[orderKey]) continue;
      counter += 1;
      await trx(ticketTable).insert({
        document_id: randomUUID().replace(/-/g, ''),
        restaurant_key: restaurantKey,
        order_key: orderKey,
        session_key: state.session_key,
        number: counter,
        created_at: new Date(),
        updated_at: new Date(),
      }).onConflict('order_key').ignore();
      const inserted = await trx(ticketTable).where({ order_key: orderKey, restaurant_key: restaurantKey }).select(['number']).first();
      if (!inserted) throw new Error(`Receiver ticket could not be persisted for order ${orderKey}`);
      assignments[orderKey] = inserted.number;
    }
    await trx(table).where({ id: state.id }).update({ counter, updated_at: new Date() });
    return { counter, assignments };
  });
}
