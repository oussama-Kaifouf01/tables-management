import fs from 'fs';
import path from 'path';
import * as el from '../../../services/elevenlabs';
import { generateKnowledgeBaseText } from '../../../services/sheAnswersKnowledge';
import { buildAgentSystemPrompt } from '../../../services/sheAnswersPrompt';
import { PLAN_LIMITS, type Plan } from '../../../utils/planLimits';

const GLOBAL_CONFIG_PATH = path.join(__dirname, '../../../../config/sheAnswersGlobalConfig.json');

function loadGlobalConfig(): { promptTemplate: string; tools: any[] } {
  try {
    return JSON.parse(fs.readFileSync(GLOBAL_CONFIG_PATH, 'utf8'));
  } catch {
    return { promptTemplate: '', tools: [] };
  }
}

function saveGlobalConfig(config: { promptTemplate: string; tools: any[] }): void {
  fs.writeFileSync(GLOBAL_CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

async function assertPlatformAdmin(ctx: any): Promise<boolean> {
  const email = ctx.state.user?.email;
  const allowed = process.env.PLATFORM_ADMIN_EMAIL;
  if (!allowed || email !== allowed) {
    ctx.forbidden('Platform admin only.');
    return false;
  }
  return true;
}

async function getCallerRestaurant(ctx: any, strapiInstance: any) {
  const restaurants = await strapiInstance
    .documents('api::restaurant.restaurant')
    .findMany({
      filters: { user: { id: { $eq: ctx.state.user.id } } },
      fields: [
        'documentId',
        'name',
        'slug',
        'phone',
        'languageCode',
        'sheAnswersMood',
        'elevenlabsAgentId',
        'elevenlabsPhoneNumberId',
        'sheAnswersPhoneNumber',
        'elevenlabsKnowledgeBaseId',
        'plan',
        'sheAnswersTestCallsUsed',
      ],
      populate: { address: true },
    });
  return restaurants?.[0] ?? null;
}

function buildServerTools(strapiPublicBase: string, restaurantSlug: string) {
  return [
    {
      name: 'check_availability',
      description: `Check available booking time slots for a given date and party size. Always call this before confirming a time slot. The restaurant slug is always "${restaurantSlug}" — do not ask the caller for it.`,
      url: `${strapiPublicBase}/api/public/availability`,
      method: 'GET' as const,
      parameters: [
        {
          name: 'slug',
          type: 'string' as const,
          description: `Restaurant slug — always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'people',
          type: 'number' as const,
          description: 'Number of guests',
          required: true,
        },
        {
          name: 'time',
          type: 'string' as const,
          description:
            "Caller's preferred time in HH:MM 24-hour format. " +
            'The response will include data.requestedSlot: the specific table/combination available at that time (null if that time is fully booked). ' +
            'data.availableSlots always contains all available times for fallback.',
          required: false,
        },
      ],
    },
    {
      name: 'create_booking',
      description: `Create a reservation after confirming all details with the guest. Always call check_availability first. The restaurantSlug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/bookings`,
      method: 'POST' as const,
      parameters: [
        {
          name: 'restaurantSlug',
          type: 'string' as const,
          description: `Restaurant slug — always use: ${restaurantSlug}`,
          required: true,
        },
        {
          name: 'date',
          type: 'string' as const,
          description: 'Date in YYYY-MM-DD format',
          required: true,
        },
        {
          name: 'time',
          type: 'string' as const,
          description: 'Time in HH:MM 24-hour format',
          required: true,
        },
        {
          name: 'people',
          type: 'number' as const,
          description: 'Number of guests',
          required: true,
        },
        {
          name: 'guestName',
          type: 'string' as const,
          description: "Guest's full name",
          required: true,
        },
        {
          name: 'guestPhone',
          type: 'string' as const,
          description: "Guest's phone number. You do NOT have access to the caller's number — you MUST explicitly ask the guest for their phone number before calling this tool.",
          required: true,
        },
        {
          name: 'guestEmail',
          type: 'string' as const,
          description: "Guest's email address (optional)",
          required: false,
        },
        {
          name: 'message',
          type: 'string' as const,
          description: 'Special requests or notes from the guest (optional)',
          required: false,
        },
        {
          name: 'source',
          type: 'string' as const,
          description: 'Booking source — always use the value: she_answers',
          required: true,
        },
        {
          name: 'acceptedTerms',
          type: 'boolean' as const,
          description: 'Terms acceptance — always use the value: true',
          required: true,
        },
        {
          name: 'tableDocumentIds',
          type: 'string' as const,
          description:
            'Comma-separated table documentId(s) from check_availability. ' +
            'Use the exact tableDocumentIds value from the chosen entry in data.availableSlots.',
          required: true,
        },
      ],
    },
  ];
}

// ----------------------------------------------------------------
// Controller
// ----------------------------------------------------------------

export default {

  // POST /api/she-answers/provision
  async provision(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is already provisioned for this restaurant.');
    }

    const plan: Plan = (restaurant as any).plan ?? 'free';
    const limits = PLAN_LIMITS[plan];

    if (!limits.phoneNumberAllowed) {
      return ctx.forbidden(
        'Phone number assignment requires a Pro or Enterprise plan. Upgrade to assign a real phone number.',
      );
    }

    const voiceId: string | undefined = (ctx.request.body as any)?.voiceId || undefined;

    // Find an available phone number from the ElevenLabs pool
    const allNumbers = await el.listPhoneNumbers();
    // ElevenLabs API uses `assigned_agent` object (not a top-level `agent_id` field)
    const available = allNumbers.find((n) => !n.assigned_agent);
    if (!available) {
      return ctx.badRequest(
        'No phone numbers are available in the pool. Please contact support.',
      );
    }

    // Load full restaurant data for knowledge base generation
    const fullRestaurant = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findOne({
        documentId: restaurant.documentId,
        populate: {
          openingHours: { populate: { areas: true } },
          areas: { populate: { tables: true } },
          address: true,
        },
      });

    const strapiPublicBase =
      process.env.STRAPI_PUBLIC_URL || 'http://localhost:1337';

    // Use global config tools if defined, otherwise build per-restaurant defaults
    const globalConfig = loadGlobalConfig();
    const serverTools = globalConfig.tools.length > 0
      ? globalConfig.tools
      : buildServerTools(strapiPublicBase, restaurant.slug);

    // Use global prompt template if set, otherwise build default
    let systemPrompt: string;
    if (globalConfig.promptTemplate) {
      systemPrompt = globalConfig.promptTemplate
        .replace('{restaurant_name}', restaurant.name)
        .replace('{restaurant_slug}', restaurant.slug)
        .replace('{phone}', restaurant.phone ?? '')
        .replace('{timezone}', (restaurant as any).timezoneId ?? 'UTC');
    } else {
      systemPrompt = buildAgentSystemPrompt({
        name: restaurant.name,
        slug: restaurant.slug,
        phone: restaurant.phone,
        languageCode: restaurant.languageCode,
        timezoneId: (restaurant as any).timezoneId ?? 'UTC',
      });
    }

    // Create ElevenLabs agent
    const { agent_id } = await el.createAgent({
      name: `${restaurant.name} — SheAnswers`,
      systemPrompt,
      serverTools,
      voiceId,
    });

    // Add knowledge base document
    const knowledgeText = generateKnowledgeBaseText(fullRestaurant);
    const kb = await el.addKnowledgeBase(agent_id, `${restaurant.name} Info`, knowledgeText);

    // Assign phone number to agent and set pre-call webhook
    await el.assignPhoneNumber(available.phone_number_id, agent_id, strapiPublicBase);

    // Persist ElevenLabs IDs back to the restaurant
    await strapiInstance.documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: {
        elevenlabsAgentId: agent_id,
        elevenlabsPhoneNumberId: available.phone_number_id,
        sheAnswersPhoneNumber: available.phone_number,
        elevenlabsKnowledgeBaseId: kb?.id ?? null,
        featureSheAnswers: true,
      },
    });

    ctx.status = 201;
    return {
      data: {
        agentId: agent_id,
        phoneNumber: available.phone_number,
        message: 'SheAnswers provisioned successfully.',
      },
    };
  },

  // POST /api/she-answers/deprovision
  async deprovision(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    // Unassign phone number first
    if (restaurant.elevenlabsPhoneNumberId) {
      await el.unassignPhoneNumber(restaurant.elevenlabsPhoneNumberId);
    }

    // Delete the agent
    await el.deleteAgent(restaurant.elevenlabsAgentId);

    // Clear all ElevenLabs fields on the restaurant
    await strapiInstance.documents('api::restaurant.restaurant').update({
      documentId: restaurant.documentId,
      data: {
        elevenlabsAgentId: null,
        elevenlabsPhoneNumberId: null,
        sheAnswersPhoneNumber: null,
        elevenlabsKnowledgeBaseId: null,
        featureSheAnswers: false,
      },
    });

    return { data: { message: 'SheAnswers deprovisioned successfully.' } };
  },

  // POST /api/she-answers/sync
  async sync(ctx: any) {
    const strapiInstance = strapi as any;
    console.log('[sync] start');

    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    console.log('[sync] restaurant:', restaurant.slug, '| agentId:', restaurant.elevenlabsAgentId, '| kbId:', restaurant.elevenlabsKnowledgeBaseId);

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const strapiPublicBase = process.env.STRAPI_PUBLIC_URL ?? 'http://localhost:1337';
    const serverTools = buildServerTools(strapiPublicBase, restaurant.slug);

    // Convert ElevenLabsServerTool[] → ElevenLabs webhook tool format
    const elTools = serverTools.map((t) => {
      const params = t.parameters || [];
      const properties = Object.fromEntries(
        params.map((p) => [p.name, { type: p.type, description: p.description }]),
      );
      const required = params.filter((p) => p.required).map((p) => p.name);
      return {
        type: 'webhook',
        name: t.name,
        description: t.description,
        api_schema: {
          url: t.url,
          method: t.method,
          query_params_schema: t.method === 'GET' ? { properties, required } : undefined,
          request_body_schema: t.method === 'POST' ? { type: 'object', properties, required } : undefined,
        },
      };
    });

    // Load full data for KB generation
    console.log('[sync] loading full restaurant data...');
    const fullRestaurant = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findOne({
        documentId: restaurant.documentId,
        populate: {
          openingHours: { populate: { areas: true } },
          areas: { populate: { tables: true } },
          address: true,
        },
      });
    console.log('[sync] full restaurant loaded');

    const knowledgeText = generateKnowledgeBaseText(fullRestaurant);
    const systemPrompt = buildAgentSystemPrompt({
      name: restaurant.name,
      slug: restaurant.slug,
      phone: restaurant.phone,
      languageCode: restaurant.languageCode,
      mood: (restaurant as any).sheAnswersMood ?? 'professional',
    });

    // 1. Update tools
    console.log('[sync] updating tools...');
    await el.updateAgentTools(restaurant.elevenlabsAgentId, elTools);
    console.log('[sync] tools updated');

    // 2. Update system prompt
    console.log('[sync] updating system prompt...');
    await el.updateAgentSystemPrompt(restaurant.elevenlabsAgentId, systemPrompt);
    console.log('[sync] system prompt updated');

    // 3. Replace knowledge base — fetch current KB IDs live from EL to avoid a DB write
    console.log('[sync] fetching agent from EL to get current KB docs...');
    const agentDetail = await el.getAgent(restaurant.elevenlabsAgentId);
    const kbDocs = agentDetail.conversation_config?.agent?.prompt?.knowledge_base ?? [];
    console.log('[sync] current KB docs:', kbDocs.map((d: any) => d.id));

    // Delete all existing KB docs
    for (const doc of kbDocs) {
      console.log('[sync] deleting KB doc:', doc.id);
      await el.deleteKnowledgeBaseDoc(doc.id);
    }

    // Upload fresh KB
    console.log('[sync] uploading new KB...');
    await el.addKnowledgeBase(restaurant.elevenlabsAgentId, `${restaurant.name} Info`, knowledgeText);
    console.log('[sync] KB uploaded');

    console.log('[sync] done');
    return { data: { message: 'Agent tools, system prompt, and knowledge base synced successfully.' } };
  },

  // GET /api/she-answers/conversations?cursor=&pageSize=
  async listConversations(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const { cursor, pageSize } = ctx.query as { cursor?: string; pageSize?: string };
    const result = await el.listConversations(
      restaurant.elevenlabsAgentId,
      cursor,
      pageSize ? parseInt(pageSize, 10) : 20,
    );

    // Fetch she_answers bookings for this restaurant (last 90 days) for time-window linking
    const since = new Date();
    since.setDate(since.getDate() - 90);
    const sheBookings = await strapiInstance
      .documents('api::booking.booking')
      .findMany({
        filters: {
          restaurant: { documentId: { $eq: restaurant.documentId } },
          source: { $eq: 'she_answers' },
          createdAt: { $gte: since.toISOString() },
        },
        fields: ['documentId', 'createdAt', 'date', 'time', 'people'],
        populate: { guest: true },
        pagination: { pageSize: 200 },
      });

    const enriched = (result.conversations ?? []).map((convo: any) => {
      const startMs = convo.start_time_unix_secs * 1000 - 30_000;   // 30s before call (clock drift)
      const endMs = (convo.start_time_unix_secs + (convo.call_duration_secs ?? 0)) * 1000 + 300_000; // 5min after
      const matched = (sheBookings ?? []).find((b: any) => {
        const createdMs = new Date(b.createdAt).getTime();
        return createdMs >= startMs && createdMs <= endMs;
      });
      if (!matched) return convo;
      return {
        ...convo,
        linkedBooking: {
          documentId: matched.documentId,
          guestName: matched.guest?.name ?? 'Guest',
          date: matched.date,
          time: matched.time,
          people: matched.people,
        },
      };
    });

    return { data: { conversations: enriched, next_cursor: result.next_cursor } };
  },

  // GET /api/she-answers/conversations/:conversationId
  async getConversation(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');

    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    const { conversationId } = ctx.params;
    const raw = await el.getConversationTranscript(conversationId) as any;

    // Security: ensure this conversation belongs to this restaurant's agent
    if (raw.agent_id !== restaurant.elevenlabsAgentId) {
      return ctx.forbidden('This conversation does not belong to your restaurant.');
    }

    // ElevenLabs detail endpoint nests timing fields inside `metadata` (unlike the list endpoint)
    const startTimeSecs: number =
      raw.start_time_unix_secs ??
      raw.metadata?.start_time_unix_secs ??
      0;
    const durationSecs: number =
      raw.call_duration_secs ??
      raw.metadata?.call_duration_secs ??
      0;
    const callSuccessful: string =
      raw.call_successful ??
      raw.analysis?.call_successful ??
      'unknown';

    // Normalize to a flat shape the frontend expects
    const detail = {
      ...raw,
      start_time_unix_secs: startTimeSecs,
      call_duration_secs: durationSecs,
      call_successful: callSuccessful,
    };

    // Attach linked booking via time-window matching (only if we have valid timestamps)
    let linkedBooking: object | undefined;
    if (startTimeSecs > 0) {
      const startMs = startTimeSecs * 1000;
      const endMs = (startTimeSecs + durationSecs + 120) * 1000;
      const sheBookings = await strapiInstance
        .documents('api::booking.booking')
        .findMany({
          filters: {
            restaurant: { documentId: { $eq: restaurant.documentId } },
            source: { $eq: 'she_answers' },
            createdAt: {
              $gte: new Date(startMs - 5000).toISOString(),
              $lte: new Date(endMs).toISOString(),
            },
          },
          fields: ['documentId', 'createdAt', 'date', 'time', 'people'],
          populate: { guest: true },
          pagination: { pageSize: 5 },
        });
      const matched = (sheBookings ?? [])[0];
      if (matched) {
        linkedBooking = {
          documentId: matched.documentId,
          guestName: matched.guest?.name ?? 'Guest',
          date: matched.date,
          time: matched.time,
          people: matched.people,
        };
      }
    }

    return { data: linkedBooking ? { ...detail, linkedBooking } : detail };
  },

  // GET /api/she-answers/agent-config
  async getAgentConfig(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) return ctx.badRequest('SheAnswers is not provisioned.');

    const agent = await el.getAgent(restaurant.elevenlabsAgentId);
    return {
      data: {
        firstMessage: agent.conversation_config?.agent?.first_message ?? '',
        voiceId: agent.conversation_config?.tts?.voice_id ?? '',
        mood: (restaurant as any).sheAnswersMood ?? 'professional',
      },
    };
  },

  // PATCH /api/she-answers/agent-config
  async updateAgentConfig(ctx: any) {
    const { firstMessage, voiceId, mood } = ctx.request.body as {
      firstMessage?: string;
      voiceId?: string;
      mood?: string;
    };

    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) return ctx.badRequest('SheAnswers is not provisioned.');

    // Rebuild system prompt when mood changes
    const newMood = mood ?? (restaurant as any).sheAnswersMood ?? 'professional';
    const systemPrompt = mood !== undefined
      ? buildAgentSystemPrompt({
          name: restaurant.name,
          slug: restaurant.slug,
          phone: restaurant.phone,
          languageCode: restaurant.languageCode,
          mood: newMood,
        })
      : undefined;

    await el.updateAgentConfig(restaurant.elevenlabsAgentId, { firstMessage, voiceId, systemPrompt });

    if (mood !== undefined) {
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: { sheAnswersMood: mood },
      });
    }

    return { data: { ok: true } };
  },

  // GET /api/she-answers/signed-url
  async signedUrl(ctx: any) {
    const strapiInstance = strapi as any;
    const restaurant = await getCallerRestaurant(ctx, strapiInstance);
    if (!restaurant) return ctx.notFound('Restaurant not found.');
    if (!restaurant.elevenlabsAgentId) {
      return ctx.badRequest('SheAnswers is not provisioned for this restaurant.');
    }

    // Enforce test call cap for free plan
    const plan: Plan = (restaurant as any).plan ?? 'free';
    const limits = PLAN_LIMITS[plan];
    const testCallsUsed: number = (restaurant as any).sheAnswersTestCallsUsed ?? 0;

    if (limits.sheAnswersTestCalls !== Infinity && testCallsUsed >= limits.sheAnswersTestCalls) {
      return ctx.forbidden(
        `Test call limit reached (${limits.sheAnswersTestCalls}). Upgrade your plan for more calls.`,
      );
    }

    const signed_url = await el.getConversationSignedUrl(restaurant.elevenlabsAgentId);

    // Increment counter for finite plans
    if (limits.sheAnswersTestCalls !== Infinity) {
      await strapiInstance.documents('api::restaurant.restaurant').update({
        documentId: restaurant.documentId,
        data: { sheAnswersTestCallsUsed: testCallsUsed + 1 },
      });
    }

    return { data: { signed_url } };
  },

  // GET /api/she-answers/available-number
  async availableNumber(ctx: any) {
    const allNumbers = await el.listPhoneNumbers();
    const available = allNumbers.find((n) => !n.assigned_agent);
    if (!available) {
      return ctx.badRequest('No phone numbers are available in the pool.');
    }
    return { data: { phoneNumber: available.phone_number } };
  },

  // ── Platform Admin ────────────────────────────────────────────

  // GET /api/she-answers/admin/agents
  async adminListAgents(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const agents = await el.listAgents();
    return { data: agents };
  },

  // GET /api/she-answers/admin/agents/:agentId
  async adminGetAgent(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const agent = await el.getAgent(agentId);
    return { data: agent };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/prompt
  async adminUpdatePrompt(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { prompt } = ctx.request.body as any;
    if (!prompt) return ctx.badRequest('prompt is required');
    await el.updateAgentSystemPrompt(agentId, prompt);
    return { data: { message: 'Prompt updated.' } };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/tools
  async adminUpdateTools(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { tools } = ctx.request.body as any;
    if (!Array.isArray(tools)) return ctx.badRequest('tools must be an array');
    await el.updateAgentTools(agentId, tools);
    return { data: { message: 'Tools updated.' } };
  },

  // PATCH /api/she-answers/admin/agents/:agentId/knowledge-base
  async adminUpdateKnowledgeBase(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const { knowledgeBase } = ctx.request.body as any;
    if (!Array.isArray(knowledgeBase)) return ctx.badRequest('knowledgeBase must be an array');
    await el.updateAgentKnowledgeBase(agentId, knowledgeBase);
    return { data: { message: 'Knowledge base updated.' } };
  },

  // GET /api/she-answers/admin/phone-numbers
  async adminListPhoneNumbers(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const numbers = await el.listPhoneNumbers();
    return { data: numbers };
  },

  // PATCH /api/she-answers/admin/phone-numbers/:phoneNumberId
  async adminAssignPhone(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { phoneNumberId } = ctx.params;
    const { agentId } = ctx.request.body as any;
    if (agentId) {
      await el.assignPhoneNumber(phoneNumberId, agentId);
    } else {
      await el.unassignPhoneNumber(phoneNumberId);
    }
    return { data: { message: 'Phone number updated.' } };
  },

  // GET /api/she-answers/voice-preview/:voiceId
  async previewVoice(ctx: any) {
    const { voiceId } = ctx.params;
    const text =
      "Hello! Thank you for calling. How can I help you with your reservation today?";
    const audioBuffer = await el.previewVoice(voiceId, text);
    return { data: { audio: audioBuffer.toString('base64') } };
  },

  // POST /api/public/she-answers-pre-call  (auth: false)
  // Called by ElevenLabs at the start of every inbound phone call.
  // Returns a fresh system prompt with today's date injected.
  async preCallHook(ctx: any) {
    const strapiInstance = strapi as any;
    const { agent_id } = ctx.request.body as { agent_id?: string };
    if (!agent_id) {
      ctx.body = {};
      return;
    }

    const restaurants = await strapiInstance
      .documents('api::restaurant.restaurant')
      .findMany({
        filters: { elevenlabsAgentId: { $eq: agent_id } },
        fields: ['documentId', 'name', 'slug', 'phone', 'languageCode', 'sheAnswersMood', 'timezoneId'],
      });
    const restaurant = restaurants?.[0];
    if (!restaurant) {
      ctx.body = {};
      return;
    }

    const tz = restaurant.timezoneId ?? 'UTC';
    const now = new Date();
    const currentDate = now.toLocaleDateString('en-GB', {
      timeZone: tz,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const freshPrompt = buildAgentSystemPrompt({
      name: restaurant.name,
      slug: restaurant.slug,
      phone: restaurant.phone,
      languageCode: restaurant.languageCode,
      mood: restaurant.sheAnswersMood ?? 'professional',
      timezoneId: tz,
      currentDate,
    });

    ctx.body = {
      conversation_config_override: {
        agent: {
          prompt: { prompt: freshPrompt },
        },
      },
    };
  },

  // GET /api/she-answers/admin/restaurant-agents
  async adminListRestaurantAgents(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const strapiInstance = strapi as any;
    const restaurants = await strapiInstance.documents('api::restaurant.restaurant').findMany({
      filters: { elevenlabsAgentId: { $notNull: true } },
      fields: ['documentId', 'name', 'slug', 'phone', 'elevenlabsAgentId'],
    });
    return {
      data: (restaurants ?? []).map((r: any) => ({
        agentId: r.elevenlabsAgentId,
        name: r.name,
        slug: r.slug,
        phone: r.phone ?? null,
      })),
    };
  },

  // GET /api/she-answers/admin/agents/:agentId/signed-url
  async adminGetAgentSignedUrl(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { agentId } = ctx.params;
    const url = await el.getConversationSignedUrl(agentId);
    return { data: { url } };
  },

  // GET /api/she-answers/admin/global-config
  async adminGetGlobalConfig(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    return { data: loadGlobalConfig() };
  },

  // PATCH /api/she-answers/admin/global-config
  async adminUpdateGlobalConfig(ctx: any) {
    if (!await assertPlatformAdmin(ctx)) return;
    const { promptTemplate, tools } = ctx.request.body as any;
    const current = loadGlobalConfig();
    const updated = {
      promptTemplate: promptTemplate !== undefined ? promptTemplate : current.promptTemplate,
      tools: tools !== undefined ? tools : current.tools,
    };
    saveGlobalConfig(updated);
    return { data: updated };
  },
};
