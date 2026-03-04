import * as el from './elevenlabs';
import { generateKnowledgeBaseText } from './sheAnswersKnowledge';
import { buildAgentSystemPrompt } from './sheAnswersPrompt';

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
        'elevenlabsAgentId',
        'elevenlabsPhoneNumberId',
        'elevenlabsKnowledgeBaseId',
      ],
    });

  if (!restaurant?.elevenlabsAgentId) {
    // SheAnswers not provisioned for this restaurant — nothing to sync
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

  // 4. Regenerate system prompt and push to ElevenLabs
  const systemPrompt = buildAgentSystemPrompt({
    name: restaurant.name,
    slug: restaurant.slug,
    phone: restaurant.phone,
    languageCode: restaurant.languageCode,
    mood: restaurant.sheAnswersMood ?? 'professional',
  });
  await el.updateAgentSystemPrompt(restaurant.elevenlabsAgentId, systemPrompt);
}
