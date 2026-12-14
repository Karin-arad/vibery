import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type LocalEnv = { url: string; anonKey: string; serviceKey: string };

let cached: LocalEnv | undefined;

/** Reads the local stack's URL and keys from `supabase status -o env`. */
export function localEnv(): LocalEnv {
  if (cached) return cached;
  const out = execSync('npx supabase status -o env', {
    encoding: 'utf8',
    env: {
      ...process.env,
      SUPABASE_INTERNAL_IMAGE_REGISTRY: 'docker.io',
      SUPABASE_TELEMETRY_DISABLED: '1',
      DO_NOT_TRACK: '1',
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const vars: Record<string, string> = {};
  for (const line of out.split('\n')) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) vars[m[1]] = m[2];
  }
  const url = vars.API_URL;
  const anonKey = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
  const serviceKey = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error('Local Supabase is not running. Run `npm run db:start` first.');
  }
  cached = { url, anonKey, serviceKey };
  return cached;
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export function anonClient(): SupabaseClient {
  const { url, anonKey } = localEnv();
  return createClient(url, anonKey, opts);
}

export function adminClient(): SupabaseClient {
  const { url, serviceKey } = localEnv();
  return createClient(url, serviceKey, opts);
}

const PASSWORD = 'test-password-123!';

/** Creates a confirmed user (via the admin API) and returns an authed client plus its id. */
export async function signInAs(
  email: string,
  metadata: Record<string, unknown> = {},
): Promise<SupabaseClient & { userId: string }> {
  const admin = adminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (createError && !/already|registered/i.test(createError.message)) throw createError;
  const client = anonClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  void created;
  return Object.assign(client, { userId: data.user.id });
}

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
}

export function appRow(ownerId: string, overrides: Record<string, unknown> = {}) {
  const id = randomUUID().slice(0, 8);
  return {
    owner_id: ownerId,
    slug: `app-${id}`,
    name: `App ${id}`,
    tagline: 'A tagline',
    description: 'A description',
    category: 'productivity',
    app_url: 'https://example.com',
    price_type: 'free',
    content_lang: 'en',
    ...overrides,
  };
}
