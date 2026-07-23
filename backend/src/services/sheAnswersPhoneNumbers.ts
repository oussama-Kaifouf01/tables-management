import * as el from './elevenlabs';
import * as twilio from './twilio';

export interface SheAnswersPhoneNumberCandidate {
  phoneNumber: string;
  twilioPhoneNumberSid: string;
  elevenlabsPhoneNumberId: string | null;
  label?: string;
}

export interface SheAnswersAdminPhoneNumber {
  phone_number_id: string;
  phone_number: string;
  label?: string;
  assigned_agent?: { agent_id: string; agent_name: string } | null;
  imported: boolean;
  twilio_phone_number_sid: string;
  capabilities?: {
    voice?: boolean;
    sms?: boolean;
    mms?: boolean;
    fax?: boolean;
  };
}

export interface TwilioAdminMessagingNumber {
  twilio_phone_number_sid: string;
  phone_number: string;
  label?: string;
  capabilities?: {
    voice?: boolean;
    sms?: boolean;
    mms?: boolean;
    fax?: boolean;
  };
}

let phoneNumberProvisionLock: Promise<void> = Promise.resolve();

export async function withPhoneNumberProvisionLock<T>(task: () => Promise<T>): Promise<T> {
  const previous = phoneNumberProvisionLock;
  let release!: () => void;
  phoneNumberProvisionLock = new Promise((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await task();
  } finally {
    release();
  }
}

function normalizePhoneNumber(phoneNumber?: string | null): string {
  return (phoneNumber ?? '').replace(/[^\d+]/g, '');
}

function isVoiceCapable(number: twilio.TwilioIncomingPhoneNumber): boolean {
  return number.capabilities?.voice !== false;
}

export async function listAvailablePhoneNumberCandidates(): Promise<SheAnswersPhoneNumberCandidate[]> {
  const [twilioNumbers, elevenlabsNumbers] = await Promise.all([
    twilio.listIncomingPhoneNumbers(),
    el.listPhoneNumbers(),
  ]);

  const elevenlabsByPhone = new Map(
    elevenlabsNumbers
      .map((number) => [normalizePhoneNumber(number.phone_number), number] as const)
      .filter(([phoneNumber]) => phoneNumber.length > 0),
  );

  return twilioNumbers
    .filter((number) => normalizePhoneNumber(number.phone_number).length > 0)
    .filter(isVoiceCapable)
    .map((number) => {
      const phoneNumber = normalizePhoneNumber(number.phone_number);
      const elevenlabsNumber = elevenlabsByPhone.get(phoneNumber);
      return {
        phoneNumber,
        twilioPhoneNumberSid: number.sid,
        elevenlabsPhoneNumberId: elevenlabsNumber?.phone_number_id ?? null,
        label: number.friendly_name,
        assignedAgent: elevenlabsNumber?.assigned_agent ?? null,
      };
    })
    .filter((number) => !number.assignedAgent)
    .map(({ assignedAgent: _assignedAgent, ...number }) => number);
}

export async function listTwilioOwnedPhoneNumbersForAdmin(): Promise<SheAnswersAdminPhoneNumber[]> {
  const [twilioNumbers, elevenlabsNumbers] = await Promise.all([
    twilio.listIncomingPhoneNumbers(),
    el.listPhoneNumbers(),
  ]);

  const elevenlabsByPhone = new Map(
    elevenlabsNumbers
      .map((number) => [normalizePhoneNumber(number.phone_number), number] as const)
      .filter(([phoneNumber]) => phoneNumber.length > 0),
  );

  return twilioNumbers
    .filter((number) => normalizePhoneNumber(number.phone_number).length > 0)
    .filter(isVoiceCapable)
    .map((number) => {
      const phoneNumber = normalizePhoneNumber(number.phone_number);
      const elevenlabsNumber = elevenlabsByPhone.get(phoneNumber);
      return {
        phone_number_id: elevenlabsNumber?.phone_number_id ?? `twilio:${number.sid}`,
        phone_number: phoneNumber,
        label: elevenlabsNumber?.label ?? number.friendly_name,
        assigned_agent: elevenlabsNumber?.assigned_agent ?? null,
        imported: Boolean(elevenlabsNumber),
        twilio_phone_number_sid: number.sid,
        capabilities: number.capabilities,
      };
    });
}

export async function listTwilioOwnedMessagingNumbersForAdmin(): Promise<TwilioAdminMessagingNumber[]> {
  const twilioNumbers = await twilio.listIncomingPhoneNumbers();

  return twilioNumbers
    .filter((number) => normalizePhoneNumber(number.phone_number).length > 0)
    .map((number) => ({
      twilio_phone_number_sid: number.sid,
      phone_number: normalizePhoneNumber(number.phone_number),
      label: number.friendly_name,
      capabilities: number.capabilities,
    }));
}

export async function getFirstAvailablePhoneNumber(): Promise<SheAnswersPhoneNumberCandidate | null> {
  return (await listAvailablePhoneNumberCandidates())[0] ?? null;
}

export async function getOrImportFirstAvailablePhoneNumber(): Promise<SheAnswersPhoneNumberCandidate | null> {
  const candidate = await getFirstAvailablePhoneNumber();
  if (!candidate) return null;
  if (candidate.elevenlabsPhoneNumberId) return candidate;

  try {
    const imported = await el.importTwilioPhoneNumber(
      candidate.phoneNumber,
      candidate.label ?? `SheAnswers ${candidate.phoneNumber}`,
    );
    return { ...candidate, elevenlabsPhoneNumberId: imported.phone_number_id };
  } catch (err) {
    const refreshed = await getFirstAvailablePhoneNumber();
    if (refreshed?.elevenlabsPhoneNumberId) return refreshed;
    throw err;
  }
}

export async function ensureElevenLabsPhoneNumberId(phoneNumberId: string): Promise<string> {
  if (!phoneNumberId.startsWith('twilio:')) return phoneNumberId;

  const twilioPhoneNumberSid = phoneNumberId.slice('twilio:'.length);
  const twilioNumbers = await twilio.listIncomingPhoneNumbers();
  const twilioNumber = twilioNumbers.find((number) => number.sid === twilioPhoneNumberSid);
  if (!twilioNumber) {
    throw new Error('Twilio phone number not found.');
  }

  const phoneNumber = normalizePhoneNumber(twilioNumber.phone_number);
  const existing = (await el.listPhoneNumbers()).find(
    (number) => normalizePhoneNumber(number.phone_number) === phoneNumber,
  );
  if (existing) return existing.phone_number_id;

  try {
    const imported = await el.importTwilioPhoneNumber(
      phoneNumber,
      twilioNumber.friendly_name ?? `SheAnswers ${phoneNumber}`,
    );
    return imported.phone_number_id;
  } catch (err) {
    const refreshed = (await el.listPhoneNumbers()).find(
      (number) => normalizePhoneNumber(number.phone_number) === phoneNumber,
    );
    if (refreshed) return refreshed.phone_number_id;
    throw err;
  }
}
