import { buildAgentTemplatePayload, type AgentTemplateContext } from './sheAnswersTemplate';
const BASE_URL = 'https://api.elevenlabs.io/v1';

function getHeaders() {
  return {
    'xi-api-key': process.env.ELEVENLABS_SECRET_KEY!,
    'Content-Type': 'application/json',
  };
}

async function elRequest(method: string, path: string, body?: unknown, timeoutMs = 30_000): Promise<any> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: getHeaders(),
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ElevenLabs ${method} ${path} failed (${res.status}): ${text}`);
  }
  // Some endpoints return empty body on success
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return null;
}

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface ElevenLabsServerTool {
  name: string;
  description: string;
  url: string;
  method: 'GET' | 'POST';
  parameters?: Array<{
    name: string;
    type: 'string' | 'number' | 'boolean';
    description: string;
    required: boolean;
    constantValue?: string;
    dynamicVariable?: string;
  }>;
}

interface ElevenLabsWebhookToolConfig {
  type: 'webhook';
  name: string;
  description: string;
  response_timeout_secs?: number;
  api_schema: {
    url: string;
    method: 'GET' | 'POST';
    path_params_schema?: Record<string, unknown>;
    query_params_schema?: { properties: Record<string, unknown>; required: string[] };
    request_body_schema?: { type: string; properties: Record<string, unknown>; required: string[]; description?: string };
    request_headers?: Record<string, unknown>;
  };
}

interface ElevenLabsToolRecord {
  id: string;
  tool_config: ElevenLabsWebhookToolConfig & Record<string, unknown>;
}

export interface ElevenLabsPhoneNumber {
  phone_number_id: string;
  phone_number: string;
  label?: string;
  /** ElevenLabs API returns `assigned_agent` object, NOT a top-level `agent_id` */
  assigned_agent?: { agent_id: string; agent_name: string } | null;
}

export interface ElevenLabsConversation {
  conversation_id: string;
  agent_id: string;
  start_time_unix_secs: number;
  call_duration_secs: number;
  status: string;
  call_successful: string;
}

export interface ElevenLabsConversationDetail extends ElevenLabsConversation {
  transcript: Array<{
    role: 'agent' | 'user';
    message: string;
    time_in_call_secs: number;
  }>;
  metadata: Record<string, unknown>;
}

// ----------------------------------------------------------------
// Agents
// ----------------------------------------------------------------

function serverToolToWebhookToolConfig(tool: ElevenLabsServerTool): ElevenLabsWebhookToolConfig {
  const params = tool.parameters || [];
  const properties = Object.fromEntries(
    params.map((param) => [param.name, param.constantValue !== undefined
      ? { type: param.type, constant_value: param.constantValue }
      : param.dynamicVariable
        ? { type: param.type, dynamic_variable: param.dynamicVariable }
        : { type: param.type, description: param.description }]),
  );
  const required = params.filter((param) => param.required).map((param) => param.name);

  return {
    type: 'webhook',
    name: tool.name,
    description: tool.description,
    response_timeout_secs: 20,
    api_schema: {
      url: tool.url,
      method: tool.method,
      path_params_schema: {},
      request_headers: {},
      query_params_schema: tool.method === 'GET' ? { properties, required } : undefined,
      request_body_schema:
        tool.method === 'POST'
          ? { type: 'object', properties, required, description: '' }
          : undefined,
    },
  };
}

function sameToolConfig(a: ElevenLabsWebhookToolConfig, b: ElevenLabsWebhookToolConfig): boolean {
  if (a?.type !== 'webhook' || !a.api_schema || !b?.api_schema) return false;
  const left = normalizeWebhookToolConfig(a);
  const right = normalizeWebhookToolConfig(b);
  return (
    left.type === right.type &&
    left.name === right.name &&
    left.description === right.description &&
    JSON.stringify(left.api_schema) === JSON.stringify(right.api_schema)
  );
}

function normalizeWebhookToolConfig(tool: ElevenLabsWebhookToolConfig): ElevenLabsWebhookToolConfig {
  const apiSchema = (tool.api_schema ?? {}) as Partial<ElevenLabsWebhookToolConfig['api_schema']>;
  return {
    type: 'webhook',
    name: tool.name,
    description: tool.description ?? '',
    response_timeout_secs: tool.response_timeout_secs ?? 20,
    api_schema: {
      url: apiSchema.url ?? '',
      path_params_schema: {},
      request_headers: {},
      ...apiSchema,
      method: apiSchema.method ?? 'GET',
      request_body_schema: apiSchema.request_body_schema
        ? { description: '', ...apiSchema.request_body_schema }
        : undefined,
    },
  };
}

async function listTools(): Promise<ElevenLabsToolRecord[]> {
  const result = await elRequest('GET', '/convai/tools');
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.tools)) return result.tools;
  return [];
}

async function createTool(toolConfig: ElevenLabsWebhookToolConfig): Promise<ElevenLabsToolRecord> {
  return elRequest('POST', '/convai/tools', { tool_config: toolConfig });
}

async function ensureToolIds(toolConfigs: ElevenLabsWebhookToolConfig[]): Promise<string[]> {
  const existingTools = await listTools();
  const ids: string[] = [];

  for (const rawToolConfig of toolConfigs) {
    const toolConfig = normalizeWebhookToolConfig(rawToolConfig);
    const existing = existingTools.find((tool) => sameToolConfig(tool.tool_config, toolConfig));
    if (existing) {
      ids.push(existing.id);
      continue;
    }

    const created = await createTool(toolConfig);
    existingTools.push(created);
    ids.push(created.id);
  }

  return ids;
}

export async function createAgent(payload: AgentTemplateContext & {
  serverTools: ElevenLabsServerTool[];
}): Promise<{ agent_id: string }> {
  if (payload.serverTools.length === 0) throw new Error('Enable orders or reservations before provisioning a voice agent.');
  const toolIds = await ensureToolIds(payload.serverTools.map(serverToolToWebhookToolConfig));
  return elRequest('POST', '/convai/agents/create', buildAgentTemplatePayload(payload, toolIds));
}

export async function updateAgentSystemPrompt(agentId: string, systemPrompt: string): Promise<void> {
  await elRequest('PATCH', `/convai/agents/${agentId}`, {
    conversation_config: {
      agent: {
        prompt: {
          prompt: systemPrompt,
        },
      },
    },
  });
}

export async function updateAgentConfig(
  agentId: string,
  config: { firstMessage?: string; voiceId?: string; systemPrompt?: string },
): Promise<void> {
  const agentPayload: any = {};
  if (config.firstMessage !== undefined) agentPayload.first_message = config.firstMessage;
  if (config.systemPrompt !== undefined) agentPayload.prompt = { prompt: config.systemPrompt };

  const patch: any = { conversation_config: {} };
  if (Object.keys(agentPayload).length > 0) patch.conversation_config.agent = agentPayload;
  if (config.voiceId !== undefined) patch.conversation_config.tts = { voice_id: config.voiceId };

  if (Object.keys(patch.conversation_config).length === 0) return;
  await elRequest('PATCH', `/convai/agents/${agentId}`, patch);
}

export async function deleteAgent(agentId: string): Promise<void> {
  await elRequest('DELETE', `/convai/agents/${agentId}`);
}

// ----------------------------------------------------------------
// Knowledge Base
// ----------------------------------------------------------------

export async function addKnowledgeBase(
  agentId: string,
  name: string,
  text: string,
): Promise<{ id: string }> {
  // ElevenLabs expects a multipart form upload for knowledge base docs
  const apiKey = process.env.ELEVENLABS_SECRET_KEY!;
  const formData = new FormData();
  const blob = new Blob([text], { type: 'text/plain' });
  formData.append('file', blob, `${name}.txt`);
  formData.append('name', name);

  const res = await fetch(`${BASE_URL}/convai/agents/${agentId}/add-to-knowledge-base`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey },
    body: formData,
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs addKnowledgeBase failed (${res.status}): ${errText}`);
  }

  return res.json() as Promise<{ id: string }>;
}

/**
 * ElevenLabs has no update endpoint for KB docs — delete the old doc then
 * upload a fresh one attached to the agent.  Returns the new doc id.
 * Deleting the doc also removes it from the agent's KB list on EL's side.
 */
export async function replaceKnowledgeBase(
  agentId: string,
  oldKbId: string,
  name: string,
  text: string,
): Promise<string> {
  // 1. Delete the old document (404 = already gone, safe to ignore)
  await deleteKnowledgeBaseDoc(oldKbId);

  // 2. Upload new content and attach to agent in one call
  const { id: newKbId } = await addKnowledgeBase(agentId, name, text);
  return newKbId;
}

// ----------------------------------------------------------------
// Phone Numbers
// ----------------------------------------------------------------

export async function getConversationSignedUrl(agentId: string): Promise<string> {
  const result = await elRequest('GET', `/convai/conversation/get_signed_url?agent_id=${agentId}`);
  return result.signed_url as string;
}

export async function listPhoneNumbers(): Promise<ElevenLabsPhoneNumber[]> {
  const result = await elRequest('GET', '/convai/phone-numbers');
  // Response shape may be { phone_numbers: [...] } or just an array
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.phone_numbers)) return result.phone_numbers;
  return [];
}

export async function importTwilioPhoneNumber(
  phoneNumber: string,
  label?: string,
): Promise<{ phone_number_id: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) {
    throw new Error('Twilio credentials are not configured.');
  }

  return elRequest('POST', '/convai/phone-numbers', {
    phone_number: phoneNumber,
    label: label ?? phoneNumber,
    sid,
    token,
  });
}

export async function assignPhoneNumber(
  phoneNumberId: string,
  agentId: string,
  strapiPublicBase?: string,
): Promise<void> {
  const body: any = { agent_id: agentId };
  if (strapiPublicBase) {
    body.phone_number_config = {
      conversation_init_client_data_webhook: {
        url: `${strapiPublicBase}/api/public/she-answers-pre-call`,
        method: 'POST',
      },
    };
  }
  await elRequest('PATCH', `/convai/phone-numbers/${phoneNumberId}`, body);
}

export async function unassignPhoneNumber(phoneNumberId: string): Promise<void> {
  await elRequest('PATCH', `/convai/phone-numbers/${phoneNumberId}`, { agent_id: null });
}

// ----------------------------------------------------------------
// Conversations
// ----------------------------------------------------------------

export async function listConversations(
  agentId: string,
  cursor?: string,
  pageSize = 20,
): Promise<{ conversations: ElevenLabsConversation[]; next_cursor?: string }> {
  const params = new URLSearchParams({ agent_id: agentId, page_size: String(pageSize) });
  if (cursor) params.set('cursor', cursor);
  return elRequest('GET', `/convai/conversations?${params.toString()}`);
}

export async function getConversationTranscript(
  conversationId: string,
  timeoutMs = 30_000,
): Promise<ElevenLabsConversationDetail> {
  return elRequest('GET', `/convai/conversations/${conversationId}`, undefined, timeoutMs);
}

// ----------------------------------------------------------------
// Admin — Agents
// ----------------------------------------------------------------

export interface ElevenLabsAgentDetail {
  agent_id: string;
  name: string;
  conversation_config: {
    agent: {
      first_message: string;
      prompt: {
        prompt: string;
        tools?: any[];
        tool_ids?: string[];
        knowledge_base: { id: string; name: string; type: string }[];
        ignore_default_personality: boolean;
        rag: { enabled: boolean };
      };
    };
    tts?: { voice_id: string };
  };
}

export async function listAgents(): Promise<{ agent_id: string; name: string }[]> {
  const result = await elRequest('GET', '/convai/agents');
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.agents)) return result.agents;
  return [];
}

export async function getAgent(agentId: string): Promise<ElevenLabsAgentDetail> {
  const agent = await elRequest('GET', `/convai/agents/${agentId}`);
  const prompt = agent?.conversation_config?.agent?.prompt;
  const toolIds: string[] = prompt?.tool_ids ?? [];

  if (prompt && !Array.isArray(prompt.tools) && toolIds.length > 0) {
    const tools = await listTools();
    prompt.tools = toolIds
      .map((toolId) => tools.find((tool) => tool.id === toolId)?.tool_config)
      .filter(Boolean);
  }

  return agent;
}

export async function updateAgentTools(agentId: string, tools: any[]): Promise<void> {
  const toolIds = await ensureToolIds(tools as ElevenLabsWebhookToolConfig[]);
  await elRequest('PATCH', `/convai/agents/${agentId}`, {
    conversation_config: { agent: { prompt: { tool_ids: toolIds } } },
  });
}

export async function updateAgentKnowledgeBase(
  agentId: string,
  kbDocs: { id: string; name: string; type: string }[],
): Promise<void> {
  await elRequest('PATCH', `/convai/agents/${agentId}`, {
    conversation_config: { agent: { prompt: { knowledge_base: kbDocs } } },
  });
}

export async function deleteKnowledgeBaseDoc(kbId: string): Promise<void> {
  try {
    await elRequest('DELETE', `/convai/knowledge-base/${kbId}`);
  } catch (err: any) {
    // Treat "not found" as already deleted — idempotent
    if (!err?.message?.includes('(404)')) throw err;
  }
}

// ----------------------------------------------------------------
// Voice Preview
// ----------------------------------------------------------------

export async function previewVoice(voiceId: string, text: string): Promise<Buffer> {
  const apiKey = process.env.ELEVENLABS_SECRET_KEY!;
  const res = await fetch(`${BASE_URL}/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      model_id: 'eleven_flash_v2_5',
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs previewVoice failed (${res.status}): ${errText}`);
  }
  return Buffer.from(await res.arrayBuffer());
}
