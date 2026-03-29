/**
 * Override users-permissions to ensure registration is always enabled.
 * Without a persistent SQLite volume, pluginStore resets on every deploy
 * and the default allow_register is false. This patches the register
 * controller to skip that check.
 *
 * Also adds a custom PATCH /api/users/me/profile endpoint so authenticated
 * users can update their own fullName without needing the broad user.update
 * permission.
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

  // Custom controller: PATCH /api/users/me/profile
  // Allows authenticated users to update their own fullName only.
  plugin.controllers.user.updateMe = async (ctx: any) => {
    const userId = ctx.state?.user?.id;
    if (!userId) return ctx.unauthorized();

    const { fullName } = ctx.request.body as { fullName?: string };

    await (strapi as any).db
      .query('plugin::users-permissions.user')
      .update({ where: { id: userId }, data: { fullName } });

    ctx.body = { ok: true };
  };

  // Register before wildcard routes so /users/me/profile isn't caught by /users/:id
  plugin.routes['content-api'].routes.unshift({
    method: 'PUT',
    path: '/users/me/profile',
    handler: 'user.updateMe',
    config: {
      prefix: '',
      policies: [],
      middlewares: [],
    },
  });

  return plugin;
};
