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

function getCredentials() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error('Twilio credentials are not configured.');
  }
  return { accountSid, authToken };
}

async function twilioRequest(url: string): Promise<any> {
  const { accountSid, authToken } = getCredentials();
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Twilio GET ${url} failed (${res.status}): ${text}`);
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
