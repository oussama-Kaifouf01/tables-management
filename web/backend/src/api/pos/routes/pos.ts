export default {
  routes: [
    // ── Booking → POS ────────────────────────────────────────────────────────
    {
      method: 'POST',
      path: '/pos/bookings/:documentId/ensure-order',
      handler: 'pos.ensureOrderForBooking',
      config: { policies: [] },
    },
    // ── Orders ──────────────────────────────────────────────────────────────
    {
      method: 'GET',
      path: '/pos/orders',
      handler: 'pos.listOrders',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/orders',
      handler: 'pos.createOrder',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/orders/:id',
      handler: 'pos.getOrder',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/orders/:id/timeline',
      handler: 'pos.getOrderTimeline',
      config: { policies: [] },
    },
    {
      method: 'PATCH',
      path: '/pos/orders/:id/status',
      handler: 'pos.updateOrderStatus',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/orders/:id/send-to-kitchen',
      handler: 'pos.sendToKitchen',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/orders/:id/checkout',
      handler: 'pos.checkout',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/orders/:id/void',
      handler: 'pos.voidOrder',
      config: { policies: [] },
    },
    // ── Payments ─────────────────────────────────────────────────────────────
    {
      method: 'POST',
      path: '/pos/payments',
      handler: 'pos.processPayment',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/payments/:id/refund',
      handler: 'pos.refundPayment',
      config: { policies: [] },
    },
    // ── Cash Sessions ────────────────────────────────────────────────────────
    {
      method: 'POST',
      path: '/pos/cash-sessions/open',
      handler: 'pos.openCashSession',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/cash-sessions/close',
      handler: 'pos.closeCashSession',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/cash-sessions/current',
      handler: 'pos.currentCashSession',
      config: { policies: [] },
    },
    { method: 'GET', path: '/pos/cash-drawer', handler: 'pos.cashDrawer', config: { policies: [] } },
    { method: 'GET', path: '/pos/expenses', handler: 'pos.listExpenses', config: { policies: [] } },
    { method: 'POST', path: '/pos/expenses', handler: 'pos.createExpense', config: { policies: [] } },
    { method: 'PUT', path: '/pos/expenses/:id', handler: 'pos.updateExpense', config: { policies: [] } },
    { method: 'DELETE', path: '/pos/expenses/:id', handler: 'pos.deleteExpense', config: { policies: [] } },
    { method: 'GET', path: '/pos/imou/config', handler: 'pos.getImouConfig', config: { policies: [] } },
    { method: 'PUT', path: '/pos/imou/config', handler: 'pos.saveImouConfig', config: { policies: [] } },
    { method: 'GET', path: '/pos/imou/cameras', handler: 'pos.listImouCameras', config: { policies: [] } },
    { method: 'PUT', path: '/pos/imou/camera', handler: 'pos.selectImouCamera', config: { policies: [] } },
    { method: 'POST', path: '/pos/imou/preview', handler: 'pos.imouPreview', config: { policies: [] } },
    { method: 'POST', path: '/pos/imou/playback', handler: 'pos.imouPlayback', config: { policies: [] } },
    // ── Menu ─────────────────────────────────────────────────────────────────
    {
      method: 'PATCH',
      path: '/pos/menu-items/:id/availability',
      handler: 'pos.setItemAvailability',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/menu-order',
      handler: 'pos.getMenuOrder',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/pos/menu-order',
      handler: 'pos.saveMenuOrder',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/dietary-tags',
      handler: 'pos.listDietaryTags',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/dietary-tags',
      handler: 'pos.createDietaryTag',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/pos/dietary-tags/:id',
      handler: 'pos.updateDietaryTag',
      config: { policies: [] },
    },
    {
      method: 'DELETE',
      path: '/pos/dietary-tags/:id',
      handler: 'pos.deleteDietaryTag',
      config: { policies: [] },
    },
    // ── Day Sessions ─────────────────────────────────────────────────────────
    {
      method: 'GET',
      path: '/pos/coupons',
      handler: 'pos.listCoupons',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/coupons',
      handler: 'pos.createCoupon',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/pos/coupons/:id',
      handler: 'pos.updateCoupon',
      config: { policies: [] },
    },
    {
      method: 'DELETE',
      path: '/pos/coupons/:id',
      handler: 'pos.deleteCoupon',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/day-sessions/:date',
      handler: 'pos.getDaySession',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/day-sessions/:date/close',
      handler: 'pos.closeDaySession',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/day-sessions/:date/reopen',
      handler: 'pos.reopenDaySession',
      config: { policies: [] },
    },
    // ── Reports ──────────────────────────────────────────────────────────────
    {
      method: 'GET',
      path: '/pos/reports/end-of-day',
      handler: 'pos.endOfDayReport',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/reports/shift',
      handler: 'pos.shiftReport',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/reports/item-sales',
      handler: 'pos.itemSalesReport',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/pos/reports/daily-summary',
      handler: 'pos.dailySummaryReport',
      config: { policies: [] },
    },
    // ── Menu AI Import ───────────────────────────────────────────────────────
    {
      method: 'POST',
      path: '/pos/menu/scan',
      handler: 'pos.scanMenu',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/pos/menu/bulk-import',
      handler: 'pos.bulkImportMenu',
      config: { policies: [] },
    },
  ],
};
