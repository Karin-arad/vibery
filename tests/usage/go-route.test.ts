import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { adminClient, anonClient, appRow, localEnv, signInAs, uniqueEmail } from '../helpers/db';

vi.mock('server-only', () => ({}));

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

let GET: typeof import('@/app/go/[slug]/route').GET;
const admin = adminClient();
let ownerId: string;
const appIds: string[] = [];

async function seed(status: 'published' | 'unpublished' | 'hidden', appUrl: string) {
  const { data, error } = await admin
    .from('apps')
    .insert(appRow(ownerId, { status, app_url: appUrl }))
    .select('id, slug')
    .single();
  if (error) throw error;
  appIds.push(data.id);
  return data as { id: string; slug: string };
}

function call(slug: string, ua: string, ip = '203.0.113.7') {
  const req = new Request(`http://localhost:3000/go/${slug}`, {
    headers: { 'user-agent': ua, 'x-forwarded-for': `${ip}, 10.0.0.1` },
  });
  return GET(req, { params: Promise.resolve({ slug }) });
}

async function openRows(appId: string) {
  const { data, error } = await admin.from('app_opens').select('*').eq('app_id', appId);
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  const env = localEnv();
  process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceKey;
  process.env.VISITOR_HASH_SECRET = 'test-secret';
  ({ GET } = await import('@/app/go/[slug]/route'));
  const owner = await signInAs(uniqueEmail('go'));
  ownerId = owner.userId;
});

afterAll(async () => {
  if (appIds.length) await admin.from('apps').delete().in('id', appIds);
});

describe('GET /go/[slug]', () => {
  it('redirects a published app to its app_url and counts repeat visits once per day', async () => {
    const app = await seed('published', 'https://example.com/live');
    for (let i = 0; i < 10; i++) {
      const res = await call(app.slug, CHROME);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://example.com/live');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    const rows = await openRows(app.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].day).toBe(new Date().toISOString().slice(0, 10));
  });

  it('counts different visitors separately', async () => {
    const app = await seed('published', 'https://example.com/two');
    await call(app.slug, CHROME, '203.0.113.1');
    await call(app.slug, CHROME, '203.0.113.2');
    expect(await openRows(app.id)).toHaveLength(2);
    const { data } = await admin.from('app_stats').select('*').eq('app_id', app.id).single();
    expect(Number(data!.opens_total)).toBe(2);
    expect(Number(data!.visitors_30d)).toBe(2);
  });

  it('redirects bots without counting them', async () => {
    const app = await seed('published', 'https://example.com/bot');
    const res = await call(app.slug, GOOGLEBOT);
    expect(res.status).toBe(302);
    expect(await openRows(app.id)).toHaveLength(0);
  });

  it('returns 404 for unpublished and hidden apps and does not count them', async () => {
    for (const status of ['unpublished', 'hidden'] as const) {
      const app = await seed(status, 'https://example.com/x');
      const res = await call(app.slug, CHROME);
      expect(res.status).toBe(404);
      expect(res.headers.get('location')).toBeNull();
      expect(await openRows(app.id)).toHaveLength(0);
    }
  });

  it('redirects without counting (and logs) when VISITOR_HASH_SECRET is missing in production', async () => {
    const app = await seed('published', 'https://example.com/nosecret');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VISITOR_HASH_SECRET', '');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await call(app.slug, CHROME);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://example.com/nosecret');
      expect(await openRows(app.id)).toHaveLength(0);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('VISITOR_HASH_SECRET'));
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
      process.env.VISITOR_HASH_SECRET = 'test-secret';
    }
  });

  it('returns 404 for an unknown slug', async () => {
    const res = await call('no-such-app-slug', CHROME);
    expect(res.status).toBe(404);
  });

  it('keeps app_opens and app_stats away from anon clients', async () => {
    const anon = anonClient();
    const opens = await anon.from('app_opens').select('*');
    expect(opens.error !== null || (opens.data ?? []).length === 0).toBe(true);
    const stats = await anon.from('app_stats').select('*');
    expect(stats.error).not.toBeNull();
    const ins = await anon.from('app_opens').insert({ app_id: appIds[0], visitor_hash: 'x', day: '2026-01-01' });
    expect(ins.error).not.toBeNull();
  });
});
