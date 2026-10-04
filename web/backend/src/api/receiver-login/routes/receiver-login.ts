export default {
  routes: [
    {
      method: 'POST',
      path: '/receiver-login/qr',
      handler: 'receiver-login.create',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/receiver-login/consume',
      handler: 'receiver-login.consume',
      config: { auth: false, policies: [] },
    },
  ],
};
