import crypto from 'crypto';

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface CachedAccessToken {
  token: string;
  expiresAt: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

export class FcmSendError extends Error {
  status: number;
  responseBody: unknown;
  fcmErrorCode: string | null;

  constructor(status: number, responseText: string, responseBody: unknown) {
    super(`FCM send failed (${status}): ${responseText}`);
    this.name = 'FcmSendError';
    this.status = status;
    this.responseBody = responseBody;
    this.fcmErrorCode = extractFcmErrorCode(responseBody);
  }
}

function extractFcmErrorCode(value: unknown): string | null {
  const details = (value as any)?.error?.details;
  if (!Array.isArray(details)) return null;
  const fcmDetail = details.find((detail) => typeof detail?.errorCode === 'string');
  return fcmDetail?.errorCode ?? null;
}

export function isFcmUnregisteredError(err: unknown): boolean {
  if (err instanceof FcmSendError) {
    return err.status === 404 && err.fcmErrorCode === 'UNREGISTERED';
  }

  const message = err instanceof Error ? err.message : String(err);
  return message.includes('"errorCode": "UNREGISTERED"') || message.includes('"errorCode":"UNREGISTERED"');
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function normalizePrivateKey(value: string): string {
  return stripWrappingQuotes(value)
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

function parseServiceAccountJson(rawValue: string): Partial<FirebaseServiceAccount> | null {
  const raw = stripWrappingQuotes(rawValue);
  try {
    return JSON.parse(raw) as Partial<FirebaseServiceAccount>;
  } catch {
    try {
      return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as Partial<FirebaseServiceAccount>;
    } catch {
      return null;
    }
  }
}

function loadServiceAccount(): FirebaseServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw?.trim()) {
    const parsed = parseServiceAccountJson(raw);
    if (parsed?.project_id && parsed.client_email && parsed.private_key) {
      return {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: normalizePrivateKey(parsed.private_key),
      };
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!projectId || !clientEmail || !privateKey) return null;

  return {
    project_id: projectId,
    client_email: clientEmail,
    private_key: normalizePrivateKey(privateKey),
  };
}

export function isFcmConfigured(): boolean {
  return loadServiceAccount() !== null;
}

async function getAccessToken(serviceAccount: FirebaseServiceAccount): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }));
  const unsignedJwt = `${header}.${payload}`;
  let signature: Buffer;
  try {
    const key = crypto.createPrivateKey(serviceAccount.private_key);
    signature = crypto
      .createSign('RSA-SHA256')
      .update(unsignedJwt)
      .sign(key);
  } catch (err: any) {
    throw new Error(
      `Firebase private key is invalid or malformed. Use the service account JSON private_key, not google-services.json. Original error: ${err?.message ?? String(err)}`,
    );
  }
  const assertion = `${unsignedJwt}.${base64Url(signature)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw new Error(`Firebase OAuth failed (${res.status}): ${await res.text()}`);
  }

  const data = await res.json() as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: Date.now() + ((data.expires_in ?? 3600) * 1000),
  };
  return data.access_token;
}

export async function sendFcmDataMessage(args: {
  token: string;
  data: Record<string, string | number | boolean | null | undefined>;
}): Promise<Record<string, unknown>> {
  const serviceAccount = loadServiceAccount();
  if (!serviceAccount) {
    throw new Error('Firebase service account is not configured.');
  }

  const accessToken = await getAccessToken(serviceAccount);
  const data = Object.fromEntries(
    Object.entries(args.data)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)]),
  );

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: args.token,
          data,
          android: {
            priority: 'HIGH',
            // Keep urgent order alarms available through short Wi-Fi outages.
            // A zero TTL silently discarded orders whenever the V2s briefly
            // lost connectivity between the kitchen and Firebase.
            ttl: '300s',
          },
        },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );

  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new FcmSendError(res.status, text, body);
  }
  return body;
}
