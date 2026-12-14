export async function enqueueSunmiTextPrint(args: { msn: string; restaurantDocumentId: string; text: string; orderId?: string }) {
  const orderId = args.orderId ?? `PRINT-${Date.now()}`;
  const payloadHex = `${Buffer.from(args.text.slice(0, 4000), 'utf8').toString('hex')}0a`;
  return strapi.documents('api::sunmi-print-job.sunmi-print-job' as any).create({ data: { orderId, msn: args.msn, payloadHex, status: 'pending', orderType: 1, orderCount: 1, restaurant: args.restaurantDocumentId } as any });
}

export async function enqueueSunmiCustomerOrder(order: any) {
  const restaurantDocumentId = order.restaurant?.documentId;
  if (!restaurantDocumentId) return null;
  const devices = await strapi.documents('api::pos-device.pos-device' as any).findMany({ filters: { restaurant: { documentId: { $eq: restaurantDocumentId } }, posType: { $eq: 'order_receiver' } }, fields: ['printerConfig'], pagination: { pageSize: 100 } });
  const printer = devices.map((device: any) => device.printerConfig).find((config: any) => !config?.receiverManaged && config?.enabled !== false && config?.serialNumber);
  if (!printer) return null;
  const lines = [
    'ORDEVO ORDER',
    `#${order.documentId ?? ''}`,
    `${order.guest?.name ?? 'Customer'}`,
    `${order.type ?? order.orderType ?? 'order'}`,
    `${order.date ?? ''} ${order.time ?? ''}`,
    '',
    ...(Array.isArray(order.preOrderItems) ? order.preOrderItems.map((item: any) => `${item.quantity ?? 1} x ${item.menuItem?.name ?? item.name ?? 'Item'}`) : []),
    '',
  ];
  return enqueueSunmiTextPrint({ msn: printer.serialNumber, restaurantDocumentId, text: lines.join('\n'), orderId: `ORDER-${order.documentId}` });
}
