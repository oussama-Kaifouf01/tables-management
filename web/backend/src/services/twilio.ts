const BASE_URL = 'https://api.twilio.com/2010-04-01';

export interface TwilioIncomingPhoneNumber {
  sid: string;
  phone_number: string;
  friendly_name?: string;
  capabilities?: {
    voice?: boolean;
    sms?: boolean;
    mms?: boolean;
    fax?: boolean;
  };
  status?: string;
  type?: string;
}

export interface SendSmsInput {
  to: string;
  body: string;
  from?: string | null;
  messagingServiceSid?: string | null;
}

export interface SendWhatsappInput {
  to: string;
  from?: string | null;
  contentSid: string;
  contentVariables: Record<string, string>;
  statusCallback?: string | null;
}

function getCredentials() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error('Twilio credentials are not configured.');
  }
  return { accountSid, authToken };
}

function getAuthorizationHeader(accountSid: string, authToken: string) {
  return `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
}

async function twilioRequest(url: string): Promise<any> {
  const { accountSid, authToken } = getCredentials();
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: getAuthorizationHeader(accountSid, authToken),
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Twilio GET ${url} failed (${res.status}): ${text}`);
  }

  return res.json();
}

export async function sendSms(input: SendSmsInput): Promise<any> {
  const { accountSid, authToken } = getCredentials();
  const from =
    input.from?.trim() ||
    process.env.TWILIO_SMS_FROM_NUMBER?.trim() ||
    process.env.TWILIO_FROM_NUMBER?.trim();
  const messagingServiceSid =
    !from ? input.messagingServiceSid?.trim() || process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() : undefined;

  if (!from && !messagingServiceSid) {
    throw new Error('Twilio SMS sender is not configured. Set TWILIO_SMS_FROM_NUMBER, TWILIO_FROM_NUMBER, or TWILIO_MESSAGING_SERVICE_SID.');
  }

  const body = new URLSearchParams({
    To: input.to,
    Body: input.body,
  });

  if (messagingServiceSid) {
    body.set('MessagingServiceSid', messagingServiceSid);
  } else if (from) {
    body.set('From', from);
  }

  const url = `${BASE_URL}/Accounts/${accountSid}/Messages.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: getAuthorizationHeader(accountSid, authToken),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Twilio POST ${url} failed (${res.status}): ${text}`);
  }

  return res.json();
}

export async function sendWhatsapp(input: SendWhatsappInput): Promise<any> {
  const { accountSid, authToken } = getCredentials();
  const from = input.from?.trim() || process.env.TWILIO_WHATSAPP_FROM_NUMBER?.trim() || process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (!from) throw new Error('Twilio WhatsApp sender is not configured. Set TWILIO_WHATSAPP_FROM_NUMBER.');

  const body = new URLSearchParams({
    To: input.to.startsWith('whatsapp:') ? input.to : `whatsapp:${input.to}`,
    From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
    ContentSid: input.contentSid,
    ContentVariables: JSON.stringify(input.contentVariables),
  });
  if (input.statusCallback) body.set('StatusCallback', input.statusCallback);

  const url = `${BASE_URL}/Accounts/${accountSid}/Messages.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: getAuthorizationHeader(accountSid, authToken), 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Twilio WhatsApp POST ${url} failed (${res.status}): ${text}`);
  }
  return res.json();
}

export async function listIncomingPhoneNumbers(): Promise<TwilioIncomingPhoneNumber[]> {
  const { accountSid } = getCredentials();
  let url: string | null = `${BASE_URL}/Accounts/${accountSid}/IncomingPhoneNumbers.json?PageSize=100`;
  const numbers: TwilioIncomingPhoneNumber[] = [];

  for (let page = 0; url && page < 20; page += 1) {
    const result = await twilioRequest(url);
    const pageNumbers = result?.incoming_phone_numbers ?? result?.incomingPhoneNumbers ?? [];
    if (Array.isArray(pageNumbers)) numbers.push(...pageNumbers);

    const nextPageUri = result?.next_page_uri ?? result?.nextPageUri ?? null;
    url = nextPageUri ? new URL(nextPageUri, 'https://api.twilio.com').toString() : null;
  }

  return numbers;
}
