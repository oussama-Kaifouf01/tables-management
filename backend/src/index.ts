import type { Core } from '@strapi/strapi';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { createMcpServer } from './mcp/server';
import { Server as SocketIOServer } from 'socket.io';
import { WebSocket as WsClient, WebSocketServer } from 'ws';
import * as el from './services/elevenlabs';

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
  'booking-page-config',
];

const ACTIONS = ['find', 'findOne', 'create', 'update', 'delete'];
const RESTAURANT_EXTRA_ACTIONS = ['findMe', 'findMeUsage'];

const SHE_ANSWERS_ACTIONS = [
  'provision',
  'deprovision',
  'sync',
  'listConversations',
  'getConversation',
  'previewVoice',
  'availableNumber',
  'signedUrl',
  'getAgentConfig',
  'updateAgentConfig',
];

const API_KEY_ACTIONS = ['list', 'generate', 'revoke'];

const PLATFORM_ADMIN_ACTIONS = [
  'adminListAgents',
  'adminGetAgent',
  'adminUpdatePrompt',
  'adminUpdateTools',
  'adminUpdateKnowledgeBase',
  'adminListPhoneNumbers',
  'adminAssignPhone',
  'adminListRestaurantAgents',
  'adminGetAgentSignedUrl',
  'adminGetGlobalConfig',
  'adminUpdateGlobalConfig',
];

const PUBLIC_READ_TYPES = [
  'restaurant',
  'opening-hour',
  'area',
  'table',
  'custom-field',
  'booking-page-config',
];

const mcpTransports = new Map<string, SSEServerTransport>();

export default {
  register(/* { strapi }: { strapi: Core.Strapi } */) {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await configurePermissions(strapi);
    registerMcpMiddleware(strapi);
    attachElevenLabsWsProxy(strapi);
    attachSocketIO(strapi);
  },
};

function attachSocketIO(strapi: Core.Strapi) {
  const httpServer = (strapi as any).server?.httpServer;
  if (!httpServer) {
    strapi.log.warn('Socket.IO: no httpServer found, skipping');
    return;
  }
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
    },
  });
  (strapi as any).io = io;
  strapi.log.info('Socket.IO attached');
}

function attachElevenLabsWsProxy(strapi: Core.Strapi) {
  const httpServer = (strapi as any).server?.httpServer;
  if (!httpServer) {
    strapi.log.warn('WS proxy: no httpServer found, skipping');
    return;
  }

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req: any, socket: any, head: any) => {
    const url = new URL(req.url, 'http://localhost');

    // /api/she-answers/ws?token=JWT  — regular user
    const isUserProxy = url.pathname === '/api/she-answers/ws';
    // /api/she-answers/admin/ws/:agentId?token=JWT  — platform admin
    const adminMatch = url.pathname.match(/^\/api\/she-answers\/admin\/ws\/(.+)$/);

    if (!isUserProxy && !adminMatch) return;

    const token = url.searchParams.get('token');
    if (!token) { socket.destroy(); return; }

    try {
      const jwtService = (strapi as any).plugin('users-permissions').service('jwt');
      const payload = await jwtService.verify(token);
      const userId = payload.id;

      let agentId: string;

      if (adminMatch) {
        const user = await (strapi as any).db
          .query('plugin::users-permissions.user')
          .findOne({ where: { id: userId }, select: ['email'] });
        const allowedEmail = process.env.PLATFORM_ADMIN_EMAIL;
        if (!allowedEmail || user?.email !== allowedEmail) { socket.destroy(); return; }
        agentId = adminMatch[1];
      } else {
        const restaurants = await (strapi as any)
          .documents('api::restaurant.restaurant')
          .findMany({ filters: { user: { id: { $eq: userId } } }, fields: ['elevenlabsAgentId'] });
        const restaurant = restaurants?.[0];
        if (!restaurant?.elevenlabsAgentId) { socket.destroy(); return; }
        agentId = restaurant.elevenlabsAgentId;
      }

      const signedUrl = await el.getConversationSignedUrl(agentId);

      wss.handleUpgrade(req, socket, head, (clientWs) => {
        const elWs = new WsClient(signedUrl);

        elWs.on('open', () => {
          clientWs.on('message', (data, isBinary) => {
            if (elWs.readyState === WsClient.OPEN) elWs.send(data, { binary: isBinary });
          });
          elWs.on('message', (data, isBinary) => {
            if (clientWs.readyState === WsClient.OPEN) clientWs.send(data, { binary: isBinary });
          });
        });

        clientWs.on('close', () => elWs.close());
        elWs.on('close', () => { if (clientWs.readyState === WsClient.OPEN) clientWs.close(); });
        clientWs.on('error', () => elWs.close());
        elWs.on('error', (err) => {
          strapi.log.error('ElevenLabs WS error:', err.message);
          if (clientWs.readyState === WsClient.OPEN) clientWs.close();
        });
      });
    } catch (err: any) {
      strapi.log.error('WS proxy auth error:', err?.message);
      socket.destroy();
    }
  });

  strapi.log.info('ElevenLabs WebSocket proxy attached');
}

function registerMcpMiddleware(strapi: Core.Strapi) {
  const app = (strapi as any).server.app;

  app.use(async (ctx: any, next: any) => {
    // SSE connection — Claude connects here
    if (ctx.path === '/mcp/sse' && ctx.method === 'GET') {
      ctx.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      ctx.status = 200;
      ctx.respond = false;

      const transport = new SSEServerTransport('/mcp/messages', ctx.res);
      const server = createMcpServer(strapi);
      await server.connect(transport);

      mcpTransports.set(transport.sessionId, transport);
      ctx.req.on('close', () => mcpTransports.delete(transport.sessionId));
      ctx.req.on('error', () => mcpTransports.delete(transport.sessionId));
      return;
    }

    // Message endpoint — Claude posts tool calls here
    if (ctx.path === '/mcp/messages' && ctx.method === 'POST') {
      const sessionId = ctx.query.sessionId as string;
      const transport = mcpTransports.get(sessionId);
      if (transport) {
        await transport.handlePostMessage(ctx.req, ctx.res, ctx.request.body);
        ctx.respond = false;
      } else {
        ctx.status = 404;
        ctx.body = { error: 'MCP session not found' };
      }
      return;
    }

    await next();
  });

  strapi.log.info('MCP server registered at /mcp/sse');
}

async function configurePermissions(strapi: Core.Strapi) {
  const pluginStore = strapi.store({
    type: 'plugin',
    name: 'users-permissions',
  });

  const marker = await pluginStore.get({ key: 'permissions_v17' });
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

    // Grant SheAnswers custom controller actions
    for (const action of SHE_ANSWERS_ACTIONS) {
      const actionStr = `api::she-answers.she-answers.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant API Key custom actions
    for (const action of API_KEY_ACTIONS) {
      const actionStr = `api::api-key.api-key.${action}`;
      const existing = await permissionQuery.findOne({
        where: { action: actionStr, role: authenticatedRole.id },
      });
      if (!existing) {
        await permissionQuery.create({
          data: { action: actionStr, role: authenticatedRole.id },
        });
      }
    }

    // Grant Platform Admin actions
    for (const action of PLATFORM_ADMIN_ACTIONS) {
      const actionStr = `api::she-answers.she-answers.${action}`;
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

  // Enable user registration (default is disabled in Strapi 5)
  const advancedSettings = (await pluginStore.get({ key: 'advanced' }) ?? {}) as Record<string, unknown>;
  await pluginStore.set({
    key: 'advanced',
    value: { ...advancedSettings, allow_register: true },
  });
  strapi.log.info('User registration enabled.');

  await pluginStore.set({ key: 'permissions_v17', value: true });
  strapi.log.info('Permission bootstrap complete.');
}
