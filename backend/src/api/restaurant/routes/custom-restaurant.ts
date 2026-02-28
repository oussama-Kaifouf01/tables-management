export default {
  routes: [
    {
      method: 'GET',
      path: '/restaurants/me',
      handler: 'restaurant.findMe',
      config: { policies: [] },
    },
  ],
};
