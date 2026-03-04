export default {
  routes: [
    {
      method: 'POST',
      path: '/she-answers/provision',
      handler: 'she-answers.provision',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/she-answers/deprovision',
      handler: 'she-answers.deprovision',
      config: { policies: [] },
    },
    {
      method: 'POST',
      path: '/she-answers/sync',
      handler: 'she-answers.sync',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/conversations',
      handler: 'she-answers.listConversations',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/conversations/:conversationId',
      handler: 'she-answers.getConversation',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/voice-preview/:voiceId',
      handler: 'she-answers.previewVoice',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/available-number',
      handler: 'she-answers.availableNumber',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/agent-config',
      handler: 'she-answers.getAgentConfig',
      config: { policies: [] },
    },
    {
      method: 'PATCH',
      path: '/she-answers/agent-config',
      handler: 'she-answers.updateAgentConfig',
      config: { policies: [] },
    },
    {
      method: 'GET',
      path: '/she-answers/signed-url',
      handler: 'she-answers.signedUrl',
      config: { policies: [] },
    },
    // ── Public (no auth) ────────────────────────────────────────
    { method: 'POST', path: '/public/she-answers-pre-call', handler: 'she-answers.preCallHook', config: { auth: false, policies: [] } },
    // ── Platform Admin ──────────────────────────────────────────
    { method: 'GET',   path: '/she-answers/admin/agents',                              handler: 'she-answers.adminListAgents',          config: { policies: [] } },
    { method: 'GET',   path: '/she-answers/admin/agents/:agentId',                     handler: 'she-answers.adminGetAgent',            config: { policies: [] } },
    { method: 'GET',   path: '/she-answers/admin/agents/:agentId/signed-url',          handler: 'she-answers.adminGetAgentSignedUrl',   config: { policies: [] } },
    { method: 'PATCH', path: '/she-answers/admin/agents/:agentId/prompt',              handler: 'she-answers.adminUpdatePrompt',        config: { policies: [] } },
    { method: 'PATCH', path: '/she-answers/admin/agents/:agentId/tools',               handler: 'she-answers.adminUpdateTools',         config: { policies: [] } },
    { method: 'PATCH', path: '/she-answers/admin/agents/:agentId/knowledge-base',      handler: 'she-answers.adminUpdateKnowledgeBase', config: { policies: [] } },
    { method: 'GET',   path: '/she-answers/admin/phone-numbers',                       handler: 'she-answers.adminListPhoneNumbers',    config: { policies: [] } },
    { method: 'PATCH', path: '/she-answers/admin/phone-numbers/:phoneNumberId',        handler: 'she-answers.adminAssignPhone',         config: { policies: [] } },
    { method: 'GET',   path: '/she-answers/admin/restaurant-agents',                   handler: 'she-answers.adminListRestaurantAgents', config: { policies: [] } },
    { method: 'GET',   path: '/she-answers/admin/global-config',                       handler: 'she-answers.adminGetGlobalConfig',     config: { policies: [] } },
    { method: 'PATCH', path: '/she-answers/admin/global-config',                       handler: 'she-answers.adminUpdateGlobalConfig',  config: { policies: [] } },
  ],
};
