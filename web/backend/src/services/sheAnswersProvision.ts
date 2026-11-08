import * as el from './elevenlabs';
import { generateKnowledgeBaseText } from './sheAnswersKnowledge';
import { buildAgentSystemPrompt } from './sheAnswersPrompt';
import { buildSheAnswersServerTools } from './sheAnswersTools';

const pending = new Map<string, Promise<string>>();

/** Serialize duplicate activation requests within the backend process. */
export async function provisionRestaurantAgent(strapiInstance: any, documentId: string, options: {
  voiceId?: string;
  allowOrders?: boolean;
  allowBookings?: boolean;
  promptTemplate?: string;
} = {}): Promise<string> {
  const existing = pending.get(documentId);
  if (existing) return existing;
  const job = provision(strapiInstance, documentId, options);
  pending.set(documentId, job);
  try { return await job; } finally { pending.delete(documentId); }
}

async function provision(strapiInstance: any, documentId: string, options: { voiceId?: string; promptTemplate?: string; allowOrders?: boolean; allowBookings?: boolean }) {
  const restaurant = await strapiInstance.documents('api::restaurant.restaurant').findOne({
    documentId,
    populate: { openingHours: { populate: { areas: true } }, areas: { populate: { tables: true } }, address: true },
  });
  if (!restaurant) throw new Error('Restaurant not found.');
  if (restaurant.elevenlabsAgentId) return restaurant.elevenlabsAgentId;
  const allowBookings = options.allowBookings ?? (restaurant.sheAnswersAllowBookings === true);
  const allowOrders = options.allowOrders ?? (restaurant.sheAnswersAllowOrders === true);
  const serverTools = buildSheAnswersServerTools(process.env.STRAPI_PUBLIC_URL || 'https://api.sheanswers.com', restaurant.slug, { allowBookings, allowOrders });
  if (!serverTools.length) throw new Error('Enable orders or reservations before provisioning a voice agent.');
  const knowledgeText = generateKnowledgeBaseText(restaurant);
  const systemPrompt = buildAgentSystemPrompt({
    name: restaurant.name, slug: restaurant.slug, phone: restaurant.phone,
    languageCode: restaurant.languageCode, timezoneId: restaurant.timezoneId,
    mood: restaurant.sheAnswersMood, allowBookings, allowOrders, promptTemplate: options.promptTemplate,
  });
  const { agent_id } = await el.createAgent({
    name: restaurant.name, slug: restaurant.slug, languageCode: restaurant.languageCode,
    timezoneId: restaurant.timezoneId, phone: restaurant.phone, voiceId: options.voiceId,
    systemPrompt, knowledgeText, serverTools,
  });
  try {
    const kb = await el.addKnowledgeBase(agent_id, `${restaurant.name} Info`, knowledgeText);
    // The ID update must not immediately overwrite the master-template prompt via lifecycle sync.
    await strapiInstance.documents('api::restaurant.restaurant').update({
      documentId,
      data: { elevenlabsAgentId: agent_id, elevenlabsKnowledgeBaseId: kb?.id ?? null, featureSheAnswers: true, sheAnswersAllowOrders: allowOrders, sheAnswersAllowBookings: allowBookings },
    });
    return agent_id;
  } catch (error) {
    // Avoid an unattached duplicate when activation is retried after an incomplete create.
    await el.deleteAgent(agent_id).catch(() => undefined);
    throw error;
  }
}
