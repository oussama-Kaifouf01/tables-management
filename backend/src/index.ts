import type { Core } from '@strapi/strapi';

const CONTENT_TYPES = [
  'restaurant',
  'api-key',
  'area',
  'opening-hour',
  'table',
  'table-combination',
  'customer',
  'custom-field',
  'choice-option',
  'booking',
  'booking-table',
  'booking-custom-field',
  'comment',
  'guest-feedback',
  'floor-plan-layout',
];

const ACTIONS = ['find', 'findOne', 'create', 'update', 'delete'];
const RESTAURANT_EXTRA_ACTIONS = ['findMe'];

const PUBLIC_READ_TYPES = [
  'restaurant',
  'opening-hour',
  'area',
  'table',
  'custom-field',
];

export default {
  register(/* { strapi }: { strapi: Core.Strapi } */) {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await configurePermissions(strapi);
  },
};

async function configurePermissions(strapi: Core.Strapi) {
  const pluginStore = strapi.store({
    type: 'plugin',
    name: 'users-permissions',
  });

  const marker = await pluginStore.get({ key: 'permissions_v6' });
  if (marker) return;

  strapi.log.info('Bootstrapping API permissions...');

  const permissionQuery = strapi.query('plugin::users-permissions.permission');
  const roleQuery = strapi.query('plugin::users-permissions.role');

  const authenticatedRole = await roleQuery.findOne({ where: { type: 'authenticated' } });
  const publicRole = await roleQuery.findOne({ where: { type: 'public' } });

  if (authenticatedRole) {
    for (const ct of CONTENT_TYPES) {
      for (const action of ACTIONS) {
        const actionStr = `api::${ct}.${ct}.${action}`;
        const existing = await permissionQuery.findOne({
          where: { action: actionStr, role: authenticatedRole.id },
        });
        if (!existing) {
          await permissionQuery.create({
            data: { action: actionStr, role: authenticatedRole.id },
          });
        }
      }
    }
    // Grant extra custom actions on restaurant
    for (const action of RESTAURANT_EXTRA_ACTIONS) {
      const actionStr = `api::restaurant.restaurant.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    strapi.log.info('Authenticated role: full CRUD granted on all content types.');
  }

  if (publicRole) {
    for (const ct of PUBLIC_READ_TYPES) {
      for (const action of ['find', 'findOne']) {
        const actionStr = `api::${ct}.${ct}.${action}`;
        const existing = await permissionQuery.findOne({
          where: { action: actionStr, role: publicRole.id },
        });
        if (!existing) {
          await permissionQuery.create({
            data: { action: actionStr, role: publicRole.id },
          });
        }
      }
    }
    strapi.log.info('Public role: read-only granted on public content types.');
  }

  // Enable user registration
  const advancedSettings = await pluginStore.get({ key: 'advanced' });
  if (advancedSettings && typeof advancedSettings === 'object') {
    await pluginStore.set({
      key: 'advanced',
      value: { ...(advancedSettings as Record<string, unknown>), allow_register: true },
    });
    strapi.log.info('User registration enabled.');
  }

  await pluginStore.set({ key: 'permissions_v6', value: true });
  strapi.log.info('Permission bootstrap complete.');
}
