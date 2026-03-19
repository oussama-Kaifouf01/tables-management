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
  ],
};
