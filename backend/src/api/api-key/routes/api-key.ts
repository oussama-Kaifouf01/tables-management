export default {
  routes: [
    {
      method: 'GET',
      path: '/api-keys',
      handler: 'api-key.list',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/api-keys/generate',
      handler: 'api-key.generate',
      config: { policies: [] },
    },
    {
      method: 'PUT',
      path: '/api-keys/:id/revoke',
      handler: 'api-key.revoke',
      config: { policies: [] },
    },
  ],
};
