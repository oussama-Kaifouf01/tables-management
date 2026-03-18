/**
 * Override users-permissions to ensure registration is always enabled.
 * Without a persistent SQLite volume, pluginStore resets on every deploy
 * and the default allow_register is false. This patches the register
 * controller to skip that check.
 */
export default (plugin: any) => {
  const originalRegister = plugin.controllers.auth.register;

  plugin.controllers.auth.register = async (ctx: any) => {
    const pluginStore = await strapi.store({
      type: 'plugin',
      name: 'users-permissions',
    });

    const settings = (await pluginStore.get({ key: 'advanced' })) as any;

    if (!settings?.allow_register) {
      await pluginStore.set({
        key: 'advanced',
        value: { ...(settings ?? {}), allow_register: true },
      });
    }

    return originalRegister(ctx);
  };

  return plugin;
};
