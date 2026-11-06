export default {
  routes: [
    {
      method: 'GET',
      path: '/restaurants/me',
      handler: 'restaurant.findMe',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/restaurants/me/usage',
      handler: 'restaurant.findMeUsage',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/stripe/connect',
      handler: 'restaurant.connectStripe',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/stripe/refresh',
      handler: 'restaurant.refreshStripeStatus',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/restaurants/receiver-switch-options',
      handler: 'restaurant.receiverSwitchRestaurants',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/restaurants/:documentId/receiver-active',
      handler: 'restaurant.receiverActiveRestaurant',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/restaurants/:documentId/receiver-asap-settings',
      handler: 'restaurant.updateReceiverAsapSettings',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/restaurants/:documentId/receiver-receipt-settings',
      handler: 'restaurant.updateReceiverReceiptSettings',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/restaurants/:documentId/receiver-day-sessions',
      handler: 'restaurant.receiverDaySessions',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/:documentId/receiver-day-sessions/start',
      handler: 'restaurant.startReceiverDay',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/:documentId/receiver-day-sessions/close',
      handler: 'restaurant.closeReceiverDay',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/restaurants/:documentId/ticket-logo',
      handler: 'restaurant.getTicketLogo',
      config: { auth: false, policies: [] },
    },
    // ── Debug (accessible via ?debug=on, auth-scoped to own restaurant) ──────
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-bookings',
      handler: 'restaurant.debugClearBookings',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-customers',
      handler: 'restaurant.debugClearCustomers',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-auto-layouts',
      handler: 'restaurant.debugClearAutoLayouts',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-pos-orders',
      handler: 'restaurant.debugClearPOSOrders',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-pos-order-history',
      handler: 'restaurant.debugClearPOSOrderHistory',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-menu',
      handler: 'restaurant.debugClearMenu',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/restaurants/me/debug/clear-customer-orders',
      handler: 'restaurant.debugClearCustomerOrders',
      config: { policies: [] },
    },
  ],
};
