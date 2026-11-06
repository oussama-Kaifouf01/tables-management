export default {
  routes: [
    {
      method: 'POST',
      path: '/public/bookings',
      handler: 'public-booking.createPublic',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/orders',
      handler: 'public-booking.createPublic',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/reservations',
      handler: 'public-booking.createPublic',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/bookings/:documentId/status',
      handler: 'public-booking.getPublicStatus',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/orders/:documentId/status',
      handler: 'public-booking.getPublicStatus',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/orders/:documentId/payment-status',
      handler: 'public-booking.refreshOrderPaymentStatus',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/revolut-webhook',
      handler: 'public-booking.handleRevolutWebhook',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/stripe-webhook',
      handler: 'public-booking.handleStripeWebhook',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/reservations/:documentId/status',
      handler: 'public-booking.getPublicStatus',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/availability',
      handler: 'public-booking.checkAvailability',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/order-availability',
      handler: 'public-booking.checkOrderAvailability',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/order-settings',
      handler: 'public-booking.getOrderSettings',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/delivery-quote',
      handler: 'public-booking.getDeliveryQuote',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/validate-address',
      handler: 'public-booking.validateDeliveryAddress',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/customer-profile',
      handler: 'public-booking.lookupCustomerProfile',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'POST',
      path: '/public/coupons/validate',
      handler: 'public-booking.validateCoupon',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/menu',
      handler: 'public-booking.getPublicMenu',
      config: {
        auth: false,
        policies: [],
      },
    },
    {
      method: 'GET',
      path: '/public/agent-menu',
      handler: 'public-booking.getPublicAgentMenu',
      config: {
        auth: false,
        policies: [],
      },
    },
  ],
};
