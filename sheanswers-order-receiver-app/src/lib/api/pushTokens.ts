import { apiFetch } from './client';

export interface RegisterTokenPayload {
  token: string;
  platform: 'ios' | 'android';
  deviceName?: string;
  deviceId?: string;
  appVersion?: string | null;
  nativeToken?: string | null;
  nativeTokenType?: string | null;
}

interface RegisterResponse {
  data: { documentId: string; token: string };
}

export async function registerDeviceToken(
  payload: RegisterTokenPayload,
): Promise<{ documentId: string }> {
  const res = await apiFetch<RegisterResponse>('/api/device-push-tokens', {
    method: 'POST',
    body: payload,
  });
  return { documentId: res.data.documentId };
}

export async function unregisterDeviceToken(documentId: string): Promise<void> {
  await apiFetch(`/api/device-push-tokens/${documentId}`, { method: 'DELETE' });
}
