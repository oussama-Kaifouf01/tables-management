import crypto from 'crypto';

const STORE_KEY = 'receiver_login_codes_v1';
const CODE_TTL_MS = 2 * 60 * 1000;

type LoginCodeRecord = {
  userId: number;
  expiresAt: string;
  createdAt: string;
  consumedAt?: string;
};

type LoginCodeStore = Record<string, LoginCodeRecord>;

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomCode(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function getStore(strapiInstance: any) {
  return strapiInstance.store({ type: 'plugin', name: 'users-permissions' });
}

async function readCodes(strapiInstance: any): Promise<LoginCodeStore> {
  const store = getStore(strapiInstance);
  const value = await store.get({ key: STORE_KEY });
  return value && typeof value === 'object' && !Array.isArray(value) ? value as LoginCodeStore : {};
}

async function writeCodes(strapiInstance: any, codes: LoginCodeStore) {
  const now = Date.now();
  const active = Object.fromEntries(
    Object.entries(codes).filter(([, record]) => new Date(record.expiresAt).getTime() > now && !record.consumedAt),
  );
  await getStore(strapiInstance).set({ key: STORE_KEY, value: active });
}

function extractCode(input: unknown): string {
  const value = typeof input === 'string' ? input.trim() : '';
  if (!value) return '';

  try {
    const parsed = JSON.parse(value);
    if (typeof parsed?.code === 'string') return parsed.code.trim();
  } catch {
    // Plain code values are valid too.
  }

  if (value.startsWith('ordevo-login:')) return value.slice('ordevo-login:'.length).trim();
  return value;
}

function publicUser(user: any) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName ?? null,
  };
}

export default {
  async create(ctx) {
    const userId = ctx.state?.user?.id;
    if (!userId) return ctx.unauthorized();

    const code = randomCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
    const codes = await readCodes(strapi);
    codes[sha256(code)] = {
      userId,
      expiresAt,
      createdAt: new Date().toISOString(),
    };
    await writeCodes(strapi, codes);

    ctx.body = {
      data: {
        code,
        qrPayload: JSON.stringify({ type: 'ordevo_receiver_login', code }),
        expiresAt,
        ttlSeconds: Math.floor(CODE_TTL_MS / 1000),
      },
    };
  },

  async consume(ctx) {
    const code = extractCode(ctx.request.body?.code ?? ctx.request.body?.qrPayload);
    if (!code) return ctx.badRequest('Missing login code.');

    const hash = sha256(code);
    const codes = await readCodes(strapi);
    const record = codes[hash];
    if (!record || record.consumedAt) return ctx.badRequest('Login code is invalid or has already been used.');

    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      delete codes[hash];
      await writeCodes(strapi, codes);
      return ctx.badRequest('Login code has expired.');
    }

    const user = await (strapi as any).db
      .query('plugin::users-permissions.user')
      .findOne({ where: { id: record.userId } });
    if (!user || user.blocked) {
      delete codes[hash];
      await writeCodes(strapi, codes);
      return ctx.unauthorized('User is not available.');
    }

    delete codes[hash];
    await writeCodes(strapi, codes);

    const jwt = await (strapi as any).plugin('users-permissions').service('jwt').issue({ id: user.id });
    ctx.body = { jwt, user: publicUser(user) };
  },
};
