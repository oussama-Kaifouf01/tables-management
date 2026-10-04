export default {
  routes: [
    {
      method: 'POST',
      path: '/public/pwa-installs',
      handler: 'pwa-install.trackPublicInstall',
      config: { auth: false, policies: [] },
    },
    {
      method: 'GET',
      path: '/pwa-installs/me',
      handler: 'pwa-install.findMine',
      config: { policies: [] },
    },
  ],
};
