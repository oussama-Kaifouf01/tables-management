export default {
  routes: [
    {
      method: 'GET',
      path: '/marketplace/restaurants',
      handler: 'marketplace.listRestaurants',
      config: { auth: false, policies: [] },
    },
    {
      method: 'GET',
      path: '/marketplace/restaurants/:slug',
      handler: 'marketplace.getRestaurant',
      config: { auth: false, policies: [] },
    },
  ],
}
