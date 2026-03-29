const round = (n: number) => Math.round(n * 100) / 100;

function isNonVoided(order: any) {
  return order.status !== 'voided';
}

function nonVoidedItems(order: any) {
  return (order.orderItems ?? []).filter((i: any) => i.status !== 'voided');
}

function computeOrderRevenue(order: any) {
  let gross = 0;
  let tax = 0;
  for (const item of nonVoidedItems(order)) {
    const qty = Number(item.quantity ?? 1);
    const price = parseFloat(item.unitPrice ?? '0');
    const taxRate = parseFloat(item.taxRate ?? '0');
    gross += qty * price;
    tax += qty * price * taxRate;
  }
  return { gross: round(gross), tax: round(tax) };
}

function sumPayments(order: any) {
  let tips = 0;
  const byTender: Record<string, number> = {
    cash: 0,
    card: 0,
    digital_wallet: 0,
    loyalty_points: 0,
    voucher: 0,
  };
  for (const p of order.payments ?? []) {
    if (p.status !== 'completed') continue;
    const amt = parseFloat(p.amount ?? '0');
    const tip = parseFloat(p.tipAmount ?? '0');
    tips += tip;
    const key = p.tenderType as string;
    if (key in byTender) byTender[key] += amt;
  }
  return { tips: round(tips), byTender };
}

// ── End-of-Day Report ─────────────────────────────────────────────────────────

export function buildEndOfDayReport(orders: any[], date: string) {
  let totalOrders = 0;
  let totalCovers = 0;
  let grossRevenue = 0;
  let taxCollected = 0;
  let totalTips = 0;
  let voidedOrders = 0;
  let voidedValue = 0;
  const byTenderType: Record<string, number> = {
    cash: 0, card: 0, digital_wallet: 0, loyalty_points: 0, voucher: 0,
  };
  const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};

  for (const order of orders) {
    if (order.status === 'voided') {
      voidedOrders++;
      const { gross } = computeOrderRevenue(order);
      voidedValue += gross;
      continue;
    }
    totalOrders++;
    totalCovers += Number(order.covers ?? 0);

    const { gross, tax } = computeOrderRevenue(order);
    grossRevenue += gross;
    taxCollected += tax;

    const { tips, byTender } = sumPayments(order);
    totalTips += tips;
    for (const [k, v] of Object.entries(byTender)) {
      byTenderType[k] = (byTenderType[k] ?? 0) + v;
    }

    for (const item of nonVoidedItems(order)) {
      const id = item.menuItem?.documentId ?? 'unknown';
      const name = item.menuItem?.name ?? 'Unknown item';
      const qty = Number(item.quantity ?? 1);
      const revenue = round(qty * parseFloat(item.unitPrice ?? '0'));
      if (!itemMap[id]) itemMap[id] = { name, qty: 0, revenue: 0 };
      itemMap[id].qty += qty;
      itemMap[id].revenue = round(itemMap[id].revenue + revenue);
    }
  }

  const topItems = Object.entries(itemMap)
    .map(([id, v]) => ({ menuItemId: id, ...v }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 10);

  return {
    date,
    totalOrders,
    totalCovers,
    grossRevenue: round(grossRevenue),
    taxCollected: round(taxCollected),
    totalTips: round(totalTips),
    netRevenue: round(grossRevenue + taxCollected + totalTips),
    byTenderType: Object.fromEntries(
      Object.entries(byTenderType).map(([k, v]) => [k, round(v)])
    ),
    voidedOrders,
    voidedValue: round(voidedValue),
    topItems,
  };
}

// ── Shift Report ──────────────────────────────────────────────────────────────

export function buildShiftReport(orders: any[], date: string) {
  const base = buildEndOfDayReport(orders, date);

  const byHourMap: Record<number, { revenue: number; covers: number; orders: number }> = {};

  for (const order of orders) {
    if (order.status === 'voided' || !order.openedAt) continue;
    const hour = new Date(order.openedAt).getUTCHours();
    if (!byHourMap[hour]) byHourMap[hour] = { revenue: 0, covers: 0, orders: 0 };
    const { gross, tax } = computeOrderRevenue(order);
    byHourMap[hour].revenue = round(byHourMap[hour].revenue + gross + tax);
    byHourMap[hour].covers += Number(order.covers ?? 0);
    byHourMap[hour].orders++;
  }

  const byHour = Object.entries(byHourMap)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([h, v]) => ({
      hour: `${String(h).padStart(2, '0')}:00`,
      revenue: round(v.revenue),
      covers: v.covers,
      orders: v.orders,
    }));

  return { ...base, byHour };
}

// ── Item Sales Report ─────────────────────────────────────────────────────────

export function buildItemSalesReport(orders: any[]) {
  const itemMap: Record<
    string,
    { menuItemId: string; menuItemName: string; quantitySold: number; totalRevenue: number; taxRevenue: number }
  > = {};

  for (const order of orders) {
    if (order.status === 'voided') continue;
    for (const item of nonVoidedItems(order)) {
      const id = item.menuItem?.documentId ?? 'unknown';
      const name = item.menuItem?.name ?? 'Unknown item';
      const qty = Number(item.quantity ?? 1);
      const price = parseFloat(item.unitPrice ?? '0');
      const taxRate = parseFloat(item.taxRate ?? '0');
      const revenue = round(qty * price);
      const taxRev = round(qty * price * taxRate);

      if (!itemMap[id]) {
        itemMap[id] = { menuItemId: id, menuItemName: name, quantitySold: 0, totalRevenue: 0, taxRevenue: 0 };
      }
      itemMap[id].quantitySold += qty;
      itemMap[id].totalRevenue = round(itemMap[id].totalRevenue + revenue);
      itemMap[id].taxRevenue = round(itemMap[id].taxRevenue + taxRev);
    }
  }

  return Object.values(itemMap).sort((a, b) => b.quantitySold - a.quantitySold);
}
