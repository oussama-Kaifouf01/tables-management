import fs from 'fs';
import path from 'path';
import * as el from './elevenlabs';
import { generateKnowledgeBaseText } from './sheAnswersKnowledge';
import { buildAgentSystemPrompt } from './sheAnswersPrompt';
import { buildSheAnswersServerTools, toElevenLabsWebhookTools } from './sheAnswersTools';

const GLOBAL_CONFIG_PATH = path.join(__dirname, '../../config/sheAnswersGlobalConfig.json');

function loadGlobalPromptTemplate(): string {
  try {
    const config = JSON.parse(fs.readFileSync(GLOBAL_CONFIG_PATH, 'utf8')) as { promptTemplate?: unknown };
    return typeof config.promptTemplate === 'string' ? config.promptTemplate : '';
  } catch {
    return '';
  }
}

/**
 * Re-syncs the ElevenLabs agent's knowledge base and system prompt for a restaurant.
 * Safe to call from lifecycle hooks — the caller is responsible for catching errors.
 *
 * @param strapiInstance - The global `strapi` object
 * @param restaurantDbId - The integer DB id of the restaurant (from lifecycle event.result.id)
 */
export async function triggerSheAnswersSync(
  strapiInstance: any,
  restaurantDbId: number,
): Promise<void> {
  // 1. Quick check — fetch only EL fields to avoid unnecessary populates
  const restaurant = await strapiInstance.db
    .query('api::restaurant.restaurant')
    .findOne({
      where: { id: restaurantDbId },
      select: [
        'id',
        'documentId',
        'name',
        'slug',
        'phone',
        'languageCode',
        'sheAnswersMood',
        'sheAnswersAllowBookings',
        'sheAnswersAllowOrders',
        'sheAnswersAllowPromptOverwrite',
        'elevenlabsAgentId',
        'elevenlabsPhoneNumberId',
        'elevenlabsKnowledgeBaseId',
      ],
    });

  if (!restaurant?.elevenlabsAgentId) {
    // SheAnswers not provisioned for this restaurant — nothing to sync
    return;
  }

  if (restaurant.sheAnswersAllowPromptOverwrite === false) {
    strapiInstance.log.info(`[SheAnswers Sync] ${restaurant.slug} is custom-managed; skipped automatic agent sync.`);
    return;
  }

  // 2. Load full restaurant data needed for knowledge base + prompt generation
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

  // 3. Regenerate knowledge base text and push to ElevenLabs
  //    Fetch current KB docs live from EL — avoids any DB write after EL calls.
  const knowledgeText = generateKnowledgeBaseText(fullRestaurant);
  const agentDetail = await el.getAgent(restaurant.elevenlabsAgentId);
  const kbDocs = agentDetail.conversation_config?.agent?.prompt?.knowledge_base ?? [];
  for (const doc of kbDocs) {
    await el.deleteKnowledgeBaseDoc(doc.id);
  }
  await el.addKnowledgeBase(restaurant.elevenlabsAgentId, `${restaurant.name} Info`, knowledgeText);

  // 4. Rebuild tool access from DB flags before other agent PATCH calls.
  // ElevenLabs may reject prompt updates while old tool document IDs are stale.
  const strapiPublicBase = process.env.STRAPI_PUBLIC_URL ?? 'http://localhost:1337';
  const serverTools = buildSheAnswersServerTools(strapiPublicBase, restaurant.slug, {
    allowBookings: restaurant.sheAnswersAllowBookings === true,
    allowOrders: restaurant.sheAnswersAllowOrders === true,
  });
  const elTools = toElevenLabsWebhookTools(serverTools);
  strapi.log.info(
    `[SheAnswers Sync] ${restaurant.slug} flags bookings=${restaurant.sheAnswersAllowBookings === true} orders=${restaurant.sheAnswersAllowOrders === true} tools=${elTools.map((tool) => tool.name).join(',') || 'none'}`,
  );
  await el.updateAgentTools(restaurant.elevenlabsAgentId, elTools);

  // 5. Regenerate system prompt and push to ElevenLabs
  if (restaurant.sheAnswersAllowPromptOverwrite !== false) {
    const systemPrompt = buildAgentSystemPrompt({
      name: restaurant.name,
      slug: restaurant.slug,
      phone: restaurant.phone,
      languageCode: restaurant.languageCode,
      mood: restaurant.sheAnswersMood ?? 'professional',
      allowBookings: restaurant.sheAnswersAllowBookings === true,
      allowOrders: restaurant.sheAnswersAllowOrders === true,
      promptTemplate: loadGlobalPromptTemplate(),
    });
    await el.updateAgentSystemPrompt(restaurant.elevenlabsAgentId, systemPrompt);
  } else {
    strapi.log.info(`[SheAnswers Sync] ${restaurant.slug} prompt overwrite disabled; skipped system prompt update.`);
  }
}
