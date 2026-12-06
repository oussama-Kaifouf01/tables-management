// Deploy the backend first. Dry-run by default; --apply patches existing tool schemas only.
// This script never writes an agent, restaurant, prompt, knowledge base, or historical order.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function bindConversationId(config, apiOrigin) {
  if (config.type !== 'webhook' || !['create_order', 'create_booking'].includes(config.name)) return null;
  const url = new URL(config.api_schema.url);
  if (url.origin !== apiOrigin || !['/api/public/orders', '/api/public/reservations'].includes(url.pathname)) return null;
  if (config.api_schema.method !== 'POST' || !config.api_schema.request_body_schema?.properties) return null;
  const existing = config.api_schema.request_body_schema.properties.conversationId;
  if (existing?.dynamic_variable === 'system__conversation_id') return null;
  const next = structuredClone(config);
  next.api_schema.request_body_schema.properties.conversationId = { type: 'string', dynamic_variable: 'system__conversation_id' };
  return next;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const base = process.env.SHEANSWERS_API_URL || 'https://api.sheanswers.com';
  const origin = new URL(base).origin;
  const token = process.env.STRAPI_API_TOKEN;
  const elevenKey = process.env.ELEVENLABS_SECRET_KEY;
  if (!token || !elevenKey) throw new Error('STRAPI_API_TOKEN and ELEVENLABS_SECRET_KEY are required.');
  async function request(baseUrl, path, headers, method = 'GET', body) {
    const response = await fetch(`${baseUrl}${path}`, { method, headers: { ...headers, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${method} ${path.split('?')[0]} returned HTTP ${response.status}`);
    return response.json();
  }
  const el = (path, method, body) => request('https://api.elevenlabs.io/v1', path, { 'xi-api-key': elevenKey }, method, body);
  const ids = new Set();
  for (let page = 1; ; page++) {
    const response = await request(base, `/api/restaurants?fields[0]=elevenlabsAgentId&pagination[pageSize]=100&pagination[page]=${page}`, { Authorization: `Bearer ${token}` });
    for (const restaurant of response.data ?? []) if (restaurant.elevenlabsAgentId) ids.add(restaurant.elevenlabsAgentId);
    if (page >= (response.meta?.pagination?.pageCount ?? 1)) break;
  }
  const fingerprint = (agent) => {
    const config = structuredClone(agent.conversation_config);
    // GET agent expands tool_ids into tools. Ignore only the binding being migrated.
    for (const tool of config?.agent?.prompt?.tools ?? []) {
      if (bindConversationId(tool, origin)) delete tool.api_schema.request_body_schema.properties.conversationId;
    }
    return createHash('sha256').update(JSON.stringify(config)).digest('hex');
  };
  const snapshots = new Map();
  const plan = new Map();
  const inspected = new Map();
  for (const id of ids) {
    const agent = await el(`/convai/agents/${id}`);
    snapshots.set(id, fingerprint(agent));
    const prompt = agent.conversation_config?.agent?.prompt;
    for (const toolId of prompt?.tool_ids ?? []) {
      const record = inspected.get(toolId) ?? await el(`/convai/tools/${toolId}`);
      inspected.set(toolId, record);
      const config = bindConversationId(record.tool_config, origin);
      if (config && JSON.stringify(config) !== JSON.stringify(record.tool_config)) {
        plan.set(toolId, { before: record.tool_config, after: config });
      }
    }
    for (const inline of prompt?.tools ?? []) {
      if (!bindConversationId(inline, origin)) continue;
      const referenced = (prompt?.tool_ids ?? []).some((toolId) => {
        const config = inspected.get(toolId)?.tool_config;
        return config?.name === inline.name && config?.api_schema?.url === inline.api_schema?.url;
      });
      if (!referenced) throw new Error(`Agent ${id} has an unreferenced inline tool; no agent configuration was changed.`);
    }
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', agents: ids.size, toolsToUpdate: plan.size }));
  if (!apply) return;
  for (const [id, change] of plan) {
    const current = await el(`/convai/tools/${id}`);
    if (JSON.stringify(current.tool_config) !== JSON.stringify(change.before)) throw new Error(`Tool ${id} changed during review; refusing to overwrite it.`);
    await el(`/convai/tools/${id}`, 'PATCH', { tool_config: change.after });
    const updated = await el(`/convai/tools/${id}`);
    const binding = updated.tool_config?.api_schema?.request_body_schema?.properties?.conversationId;
    if (binding?.dynamic_variable !== 'system__conversation_id') throw new Error(`Tool ${id} binding verification failed.`);
  }
  for (const [id, before] of snapshots) {
    const agent = await el(`/convai/agents/${id}`);
    if (fingerprint(agent) !== before) throw new Error(`Agent ${id} configuration changed during rollout; inspect concurrent edits. This script did not write agent configuration.`);
  }
  console.log('Tool bindings verified; all prompts and unrelated agent settings unchanged.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
