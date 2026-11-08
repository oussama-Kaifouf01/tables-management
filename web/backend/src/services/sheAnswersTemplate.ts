import master from './sheAnswersMasterTemplate.json';

export interface AgentTemplateContext {
  name: string;
  slug: string;
  languageCode?: string;
  timezoneId?: string;
  phone?: string;
  voiceId?: string;
  systemPrompt: string;
  knowledgeText: string;
}

/** Only reusable settings from Paolo's export are stored in the master template. */
export function buildAgentTemplatePayload(context: AgentTemplateContext, toolIds: string[]) {
  if (!context.slug.trim() || !context.name.trim()) throw new Error('Restaurant name and slug are required.');
  if (toolIds.length === 0) throw new Error('Enable orders or reservations before provisioning a voice agent.');
  const config: any = JSON.parse(JSON.stringify(master.conversation_config));
  const language = context.languageCode || 'en';
  const greetings: Record<string, string> = {
    it: `${context.name}, buongiorno. Sono Sofia, l'assistente digitale. Come posso aiutarti?`,
    en: `Hello, you've reached ${context.name}. How can I help you?`,
    fr: `Bonjour, vous êtes chez ${context.name}. Comment puis-je vous aider ?`,
    es: `Hola, has llamado a ${context.name}. ¿En qué puedo ayudarte?`,
    ar: `مرحباً، أنت تتصل بـ ${context.name}. كيف يمكنني مساعدتك؟`,
  };
  const builtInTools: any = { end_call: { type: 'system', name: 'end_call', params: { system_tool_type: 'end_call' } } };
  const transferNumber = String(context.phone ?? '').replace(/[^+\d]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(transferNumber)) {
    builtInTools.transfer_to_number = {
      type: 'system', name: 'transfer_to_number',
      description: 'Transfer to this restaurant staff when requested, for allergy safety questions, existing-order issues, or an unrecoverable ordering error.',
      disable_interruptions: true,
      params: { system_tool_type: 'transfer_to_number', enable_client_message: true, transfer_rules: [], transfers: [{
        transfer_destination: { type: 'phone', phone_number: transferNumber },
        phone_number: transferNumber,
        condition: 'The caller asks for staff, has an allergy safety question, needs help with an existing order, or an ordering error cannot be resolved.',
        transfer_type: 'sip_refer',
        custom_sip_headers: [],
        require_acceptance: false,
        sip_refer_play_dialtone: true,
      }] },
    };
  }
  config.agent = {
    ...config.agent,
    language,
    first_message: greetings[language.split('-')[0]] || greetings.en,
    prompt: {
      ...config.agent.prompt,
      prompt: `${context.systemPrompt}\n\nRestaurant context for ${context.name} (only ${context.slug})\n${context.knowledgeText}\n\nConversation style\n${master.styleInstructions}`,
      timezone: context.timezoneId || 'UTC',
      tool_ids: [...toolIds],
      knowledge_base: [],
      built_in_tools: builtInTools,
    },
  };
  if (context.voiceId) config.tts.voice_id = context.voiceId;
  return {
    name: `${context.name} — SheAnswers`,
    conversation_config: config,
    platform_settings: JSON.parse(JSON.stringify(master.platform_settings)),
  };
}
