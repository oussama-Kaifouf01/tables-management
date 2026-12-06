import { getConversationTranscript } from './elevenlabs';

export function cleanCallerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const phone = value.trim();
  // Never accept hidden caller placeholders, template strings, or agent-generated prose.
  return /^\+?[\d ()-]{5,25}$/.test(phone) ? phone : null;
}

export function callerIdFromDetails(detail: any): string | null {
  const variables = detail?.conversation_initiation_client_data?.dynamic_variables;
  const call = detail?.metadata?.phone_call;
  // A present, withheld system caller ID must not fall back to a destination number.
  if (variables && Object.prototype.hasOwnProperty.call(variables, 'system__caller_id')) {
    return cleanCallerId(variables.system__caller_id);
  }
  if (call?.direction === 'outbound') return null;
  return cleanCallerId(call?.external_number ?? call?.caller_id ?? call?.caller_number);
}

export function conversationIdFromInput(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{10,128}$/.test(value) ? value : null;
}

// Persist the activation boundary so restarts never reclassify older calls.
export async function callerIdentityActivatedAt(strapi: any): Promise<number> {
  const store = strapi.store({ type: 'core', name: 'sheanswers-caller-identity' });
  const saved = await store.get({ key: 'activatedAt' });
  if (saved) return new Date(saved).getTime();
  const activatedAt = new Date().toISOString();
  await store.set({ key: 'activatedAt', value: activatedAt });
  return new Date(activatedAt).getTime();
}

export function isFutureConversation(conversation: any, activatedAt: number): boolean {
  return Number(conversation.start_time_unix_secs ?? conversation.metadata?.start_time_unix_secs ?? 0) * 1000 >= activatedAt;
}

export function matchesConversation(record: any, conversation: any, activatedAt: number): boolean {
  if (isFutureConversation(conversation, activatedAt)) {
    return record.metadata?.sheAnswersCall?.conversationId === conversation.conversation_id;
  }
  // Historical display remains unchanged; new records never participate in legacy guesses.
  if (record.metadata?.sheAnswersCall) return false;
  const start = Number(conversation.start_time_unix_secs) * 1000 - 30_000;
  const end = (Number(conversation.start_time_unix_secs) + Number(conversation.call_duration_secs ?? 0)) * 1000 + 300_000;
  const created = new Date(record.createdAt).getTime();
  return created >= start && created <= end;
}

export async function captureCallerIdentity(
  agentId: string | undefined,
  inputConversationId: unknown,
  contactPhone: unknown,
  fetchDetail = getConversationTranscript,
) {
  const identity = {
    version: 1,
    conversationId: null as string | null,
    callerId: null as string | null,
    contactPhone: typeof contactPhone === 'string' ? contactPhone : null,
    status: 'unavailable',
  };
  const conversationId = conversationIdFromInput(inputConversationId);
  if (!agentId || !conversationId) return identity;
  try {
    const detail: any = await fetchDetail(conversationId, 4_000);
    if (detail.agent_id !== agentId || detail.conversation_id !== conversationId) return identity;
    identity.conversationId = conversationId;
    identity.callerId = callerIdFromDetails(detail);
    identity.status = 'verified';
  } catch {
    // Keep orders working during provider outages. The history endpoint independently verifies
    // this ID belongs to the restaurant before displaying any caller information.
    identity.conversationId = conversationId;
    identity.status = 'pending';
  }
  return identity;
}

// Cache only identity metadata, never transcripts; bound memory and provider concurrency.
const callerCache = new Map<string, { expires: number; callerId: string | null }>();
export async function enrichCallerIdentities(conversations: any[], agentId: string, activatedAt: number) {
  const result = conversations.map((conversation) => ({ ...conversation,
    ...(isFutureConversation(conversation, activatedAt) ? { callerIdentityVersion: 1, phoneNumber: null } : {}),
  }));
  const deadline = Date.now() + 8_000;
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, result.length) }, async () => {
    while (next < result.length) {
      const conversation = result[next++];
      if (!isFutureConversation(conversation, activatedAt)) continue;
      conversation.callerIdentityVersion = 1;
      conversation.phoneNumber = null;
      const key = `${agentId}:${conversation.conversation_id}`;
      const cached = callerCache.get(key);
      if (cached && cached.expires > Date.now()) {
        conversation.phoneNumber = cached.callerId;
        continue;
      }
      if (Date.now() >= deadline) continue;
      try {
        const detail: any = await getConversationTranscript(conversation.conversation_id, 4_000);
        if (detail.agent_id !== agentId || detail.conversation_id !== conversation.conversation_id) continue;
        conversation.phoneNumber = callerIdFromDetails(detail);
        if (callerCache.size >= 500) callerCache.delete(callerCache.keys().next().value!);
        callerCache.set(key, { expires: Date.now() + 60_000, callerId: conversation.phoneNumber });
      } catch {
        // Missing provider metadata must never be replaced with a customer-supplied number.
      }
    }
  }));
  return result;
}
