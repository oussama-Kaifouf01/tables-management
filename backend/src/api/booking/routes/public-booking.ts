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
      path: '/public/menu',
      handler: 'public-booking.getPublicMenu',
      config: {
        auth: false,
        policies: [],
      },
    },
  ],
};
