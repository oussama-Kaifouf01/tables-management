export default {
  routes: [
    {
      method: 'GET',
      path: '/receiver-app-update',
      handler: 'receiver-app-update.android',
      config: { auth: false, policies: [] },
    },
  ],
};
