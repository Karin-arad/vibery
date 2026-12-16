import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, anonClient, appRow, localEnv, signInAs, uniqueEmail } from '../helpers/db';
import { TINY_PNG } from '../helpers/png';

vi.mock('server-only', () => ({}));

// Server actions run as whoever the cookie-bound client is signed in as; tests swap that client.
let current: SupabaseClient;
vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn(async () => current) }));
vi.mock('@/lib/listing/pwa', () => ({ detectPwa: vi.fn(async () => true) }));

import { createApp, deleteApp, saveTranslation, setAppStatus, updateApp, updateProfile } from '@/lib/listing/actions';
import { detectPwa } from '@/lib/listing/pwa';
import { slugify } from '@/lib/listing/slug';
import { searchApps } from '@/lib/catalog/search';
import { getAppBySlug } from '@/lib/catalog/app';
import type { AppListingInput } from '@/lib/listing/schema';

const admin = adminClient();
const anon = anonClient();
const run = randomUUID().slice(0, 8);
let owner: SupabaseClient & { userId: string };
let other: SupabaseClient & { userId: string };
const userIds: string[] = [];

/** Uploads a PNG as `client` into its own folder and returns the storage path. */
async function upload(client: SupabaseClient & { userId: string }, name = randomUUID()) {
  const path = `${client.userId}/${name}.png`;
  const { error } = await client.storage.from('app-media').upload(path, TINY_PNG, { contentType: 'image/png' });
  expect(error).toBeNull();
  return path;
}

async function storedFiles(userId: string) {
  const { data, error } = await admin.storage.from('app-media').list(userId, { limit: 100 });
  expect(error).toBeNull();
  return (data ?? []).map((f) => `${userId}/${f.name}`);
}

async function validInput(overrides: Partial<AppListingInput> = {}): Promise<AppListingInput> {
  return {
    name: `Pocket Poet ${run}`,
    tagline: 'Write a poem with AI, one line at a time',
    description: 'You write the first line, it suggests the next three.',
    category: 'writing',
    tags: ['poetry'],
    icon_path: await upload(owner),
    screenshots: [await upload(owner), await upload(owner)],
    app_url: 'https://poet.example.com',
    price_type: 'free',
    app_languages: ['en'],
    content_lang: 'en',
    ...overrides,
  };
}

/** `client`, except that selecting from app_screenshots fails (inserts still work). */
function failScreenshotSelect(client: SupabaseClient): SupabaseClient {
  const bind = (target: object, prop: PropertyKey) => {
    const v = Reflect.get(target, prop);
    return typeof v === 'function' ? v.bind(target) : v;
  };
  return new Proxy(client, {
    get(target, prop) {
      if (prop !== 'from') return bind(target, prop);
      return (table: string) => {
        const query = target.from(table);
        if (table !== 'app_screenshots') return query;
        return new Proxy(query, {
          get(q, p) {
            if (p === 'select') return () => ({ eq: async () => ({ data: null, error: { message: 'boom' } }) });
            return bind(q, p);
          },
        });
      };
    },
  });
}

async function ownerAppCount() {
  const { count, error } = await admin.from('apps').select('id', { count: 'exact', head: true }).eq('owner_id', owner.userId);
  expect(error).toBeNull();
  return count ?? 0;
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', localEnv().serviceKey); // is_pwa is set with the service role
  owner = await signInAs(uniqueEmail('actions-owner'), { full_name: 'Noa Baker' });
  other = await signInAs(uniqueEmail('actions-other'), { full_name: 'Someone Else' });
  userIds.push(owner.userId, other.userId);
});

beforeEach(() => {
  current = owner;
  vi.mocked(detectPwa).mockClear();
});

afterAll(async () => {
  for (const id of userIds) {
    const files = await storedFiles(id);
    if (files.length) await admin.storage.from('app-media').remove(files);
    await admin.auth.admin.deleteUser(id); // cascades to profiles and apps
  }
  vi.unstubAllEnvs();
});

describe('createApp', () => {
  it('publishes immediately, sets content_lang and is_pwa, and the app appears in search', async () => {
    const input = await validInput({ content_lang: 'he' });
    const result = await createApp(input);
    expect(result).toHaveProperty('slug');
    if (!('slug' in result)) return;
    expect(result.slug).toBe(slugify(input.name));
    expect(detectPwa).toHaveBeenCalledWith('https://poet.example.com');

    const { data: row } = await admin
      .from('apps')
      .select('owner_id, status, content_lang, is_pwa, icon_path, app_screenshots ( path, position )')
      .eq('slug', result.slug)
      .single();
    expect(row).toMatchObject({ owner_id: owner.userId, status: 'published', content_lang: 'he', is_pwa: true, icon_path: input.icon_path });
    expect([...row!.app_screenshots].sort((a, b) => a.position - b.position).map((s) => s.path)).toEqual(input.screenshots);

    const found = await searchApps({ q: `Pocket Poet ${run}` }, anon);
    expect(found.items.map((i) => i.slug)).toContain(result.slug);
  });

  it('returns field errors and writes nothing for invalid input', async () => {
    const before = await ownerAppCount();
    const result = await createApp({
      ...(await validInput()),
      name: '   ',
      app_url: 'http://poet.example.com',
      screenshots: [],
      tagline: 'x'.repeat(81),
    });
    expect(result).toEqual({
      errors: { name: 'required', app_url: 'httpsOnly', screenshots: 'tooFew', tagline: 'tooLong' },
    });
    expect(await ownerAppCount()).toBe(before);
    expect(detectPwa).not.toHaveBeenCalled();
  });

  it('rejects image paths outside the user folder or with ..', async () => {
    const before = await ownerAppCount();
    const foreign = await upload(other);
    expect(await createApp(await validInput({ icon_path: foreign }))).toEqual({ errors: { icon_path: 'invalid' } });
    expect(
      await createApp(await validInput({ screenshots: [`${owner.userId}/../${other.userId}/x.png`] })),
    ).toEqual({ errors: { screenshots: 'invalid' } });
    expect(await createApp(await validInput({ icon_path: `${owner.userId}x/a.png` }))).toEqual({ errors: { icon_path: 'invalid' } });
    expect(await ownerAppCount()).toBe(before);
  });

  it('rejects image paths that point at no stored file, and an icon over 2 MB', async () => {
    const before = await ownerAppCount();
    expect(await createApp(await validInput({ icon_path: `${owner.userId}/missing-${run}.png` }))).toEqual({ errors: { icon_path: 'invalid' } });
    expect(await createApp(await validInput({ screenshots: [`${owner.userId}/missing-${run}.png`] }))).toEqual({ errors: { screenshots: 'invalid' } });
    const bigPath = `${owner.userId}/big-${run}.png`;
    const { error } = await owner.storage.from('app-media').upload(bigPath, Buffer.alloc(2 * 1024 * 1024 + 1), { contentType: 'image/png' });
    expect(error).toBeNull();
    expect(await createApp(await validInput({ icon_path: bigPath }))).toEqual({ errors: { icon_path: 'invalid' } });
    // The same file is fine as a screenshot (limit 5 MB).
    expect(await createApp(await validInput({ screenshots: [bigPath] }))).toHaveProperty('slug');
    expect(await ownerAppCount()).toBe(before + 1);
  });

  it('rejects an unknown category as a field error', async () => {
    expect(await createApp(await validInput({ category: 'nope' }))).toEqual({ errors: { category: 'invalid' } });
  });

  it('picks another slug when the natural one is taken by an app it cannot see', async () => {
    const name = `Hidden Twin ${run}`;
    const taken = slugify(name);
    const { error } = await admin.from('apps').insert(appRow(other.userId, { slug: taken, name, status: 'unpublished' }));
    expect(error).toBeNull();
    const result = await createApp(await validInput({ name }));
    expect(result).toHaveProperty('slug');
    if (!('slug' in result)) return;
    expect(result.slug).not.toBe(taken);
    expect(result.slug.startsWith(`${taken}-`)).toBe(true);
  });

  it('refuses when signed out', async () => {
    const input = await validInput();
    current = anonClient();
    expect(await createApp(input)).toEqual({ errors: { form: 'signedOut' } });
  });
});

describe('updateApp', () => {
  it('lets the owner change the listing and screenshots, keeps the slug, and removes replaced files', async () => {
    const input = await validInput({ name: `Editable ${run}` });
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');
    vi.mocked(detectPwa).mockResolvedValueOnce(false);
    const newShot = await upload(owner);
    const result = await updateApp(created.id, { ...input, name: `Renamed ${run}`, tagline: 'Now better', screenshots: [newShot, input.screenshots[0]] });
    expect(result).toEqual({ id: created.id, slug: created.slug });

    const { data: row } = await admin
      .from('apps')
      .select('slug, name, tagline, is_pwa, app_screenshots ( path, position )')
      .eq('id', created.id)
      .single();
    expect(row).toMatchObject({ slug: created.slug, name: `Renamed ${run}`, tagline: 'Now better', is_pwa: false });
    expect([...row!.app_screenshots].sort((a, b) => a.position - b.position).map((s) => s.path)).toEqual([newShot, input.screenshots[0]]);

    const files = await storedFiles(owner.userId);
    expect(files).toContain(newShot);
    expect(files).toContain(input.screenshots[0]);
    expect(files).not.toContain(input.screenshots[1]);
  });

  it('aborts before inserting screenshots when the old screenshot ids cannot be read', async () => {
    const input = await validInput({ name: `Shots Unread ${run}` });
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');
    current = failScreenshotSelect(owner);
    const result = await updateApp(created.id, { ...input, screenshots: [await upload(owner)] });
    expect(result).toEqual({ errors: { form: 'saveFailed' } });
    const { data } = await admin.from('app_screenshots').select('path').eq('app_id', created.id);
    expect(data!.map((r) => r.path).sort()).toEqual([...input.screenshots].sort());
  });

  it('dedupes tags', async () => {
    const created = await createApp(await validInput({ name: `Tags Twice ${run}`, tags: ['poetry', ' poetry', 'haiku'] }));
    if (!('slug' in created)) throw new Error('create failed');
    const { data } = await admin.from('apps').select('tags').eq('id', created.id).single();
    expect(data!.tags).toEqual(['poetry', 'haiku']);
  });

  it('fails for a non-owner and changes nothing', async () => {
    const input = await validInput({ name: `Not Yours ${run}` });
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');
    current = other;
    const result = await updateApp(created.id, {
      ...input,
      name: 'Hijacked',
      icon_path: await upload(other),
      screenshots: [await upload(other)],
    });
    expect(result).toEqual({ errors: { form: 'notFound' } });
    const { data: row } = await admin.from('apps').select('name, app_screenshots ( path )').eq('id', created.id).single();
    expect(row!.name).toBe(`Not Yours ${run}`);
    expect(row!.app_screenshots).toHaveLength(2);
  });

  it('validates input like createApp', async () => {
    const input = await validInput();
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');
    expect(await updateApp(created.id, { ...input, app_url: 'ftp://x' })).toEqual({ errors: { app_url: 'httpsOnly' } });
  });
});

describe('setAppStatus', () => {
  it('unpublishes and republishes; only the owner can', async () => {
    const input = await validInput({ name: `Toggle ${run}` });
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');

    current = other;
    expect(await setAppStatus(created.id, 'unpublished')).toEqual({ errors: { form: 'notFound' } });

    current = owner;
    expect(await setAppStatus(created.id, 'unpublished')).toEqual({ ok: true });
    expect((await searchApps({ q: `Toggle ${run}` }, anon)).items.map((i) => i.slug)).not.toContain(created.slug);
    expect(await getAppBySlug(created.slug, 'en', anon)).toBeNull();

    expect(await setAppStatus(created.id, 'published')).toEqual({ ok: true });
    expect((await searchApps({ q: `Toggle ${run}` }, anon)).items.map((i) => i.slug)).toContain(created.slug);

    expect(await setAppStatus(created.id, 'hidden' as 'published')).toEqual({ errors: { form: 'invalid' } });
  });
});

describe('deleteApp', () => {
  it('fails for a non-owner', async () => {
    const created = await createApp(await validInput());
    if (!('slug' in created)) throw new Error('create failed');
    current = other;
    expect(await deleteApp(created.id)).toEqual({ errors: { form: 'notFound' } });
    const { count } = await admin.from('apps').select('id', { count: 'exact', head: true }).eq('id', created.id);
    expect(count).toBe(1);
  });

  it('removes the row, the icon and the screenshots from storage', async () => {
    const input = await validInput();
    const created = await createApp(input);
    if (!('slug' in created)) throw new Error('create failed');
    expect(await deleteApp(created.id)).toEqual({ ok: true });

    const { count } = await admin.from('apps').select('id', { count: 'exact', head: true }).eq('id', created.id);
    expect(count).toBe(0);
    const files = await storedFiles(owner.userId);
    for (const p of [input.icon_path, ...input.screenshots]) expect(files).not.toContain(p);
  });
});

describe('saveTranslation', () => {
  it('rejects the listing’s own language', async () => {
    const created = await createApp(await validInput({ content_lang: 'en' }));
    if (!('slug' in created)) throw new Error('create failed');
    expect(await saveTranslation(created.id, 'en', { name: 'X', tagline: 'Y', description: '' })).toEqual({
      errors: { form: 'sameLanguage' },
    });
  });

  it('saves a he translation that getAppBySlug returns for he, and replaces it on save', async () => {
    const created = await createApp(await validInput({ content_lang: 'en' }));
    if (!('slug' in created)) throw new Error('create failed');
    expect(await saveTranslation(created.id, 'he', { name: 'משורר', tagline: 'שיר', description: 'תיאור' })).toEqual({ ok: true });
    expect(await saveTranslation(created.id, 'he', { name: 'משורר כיס', tagline: 'שיר שורה אחרי שורה', description: 'תיאור בעברית' })).toEqual({ ok: true });
    const app = await getAppBySlug(created.slug, 'he', anon);
    expect(app).toMatchObject({ name: 'משורר כיס', tagline: 'שיר שורה אחרי שורה', description: 'תיאור בעברית', contentLang: 'he' });
  });

  it('validates fields and ownership; empty fields remove the translation', async () => {
    const created = await createApp(await validInput({ content_lang: 'en' }));
    if (!('slug' in created)) throw new Error('create failed');
    expect(await saveTranslation(created.id, 'he', { name: '', tagline: 'x'.repeat(81), description: '' })).toEqual({
      errors: { name: 'required', tagline: 'tooLong' },
    });
    current = other;
    expect(await saveTranslation(created.id, 'he', { name: 'א', tagline: 'ב', description: '' })).toEqual({ errors: { form: 'notFound' } });

    current = owner;
    await saveTranslation(created.id, 'he', { name: 'א', tagline: 'ב', description: '' });
    expect(await saveTranslation(created.id, 'he', { name: ' ', tagline: '', description: '' })).toEqual({ ok: true });
    const { count } = await admin.from('app_translations').select('app_id', { count: 'exact', head: true }).eq('app_id', created.id);
    expect(count).toBe(0);
  });
});

describe('updateProfile', () => {
  it('saves name, bio and https links', async () => {
    expect(
      await updateProfile({ display_name: '  Noa  ', bio: 'I bake apps.', links: ['https://noa.example', ''] }),
    ).toEqual({ ok: true });
    const { data } = await admin.from('profiles').select('display_name, bio, links').eq('id', owner.userId).single();
    expect(data).toEqual({ display_name: 'Noa', bio: 'I bake apps.', links: ['https://noa.example'] });
  });

  it('validates the fields', async () => {
    expect(
      await updateProfile({ display_name: '', bio: 'x'.repeat(301), links: ['http://noa.example'] }),
    ).toEqual({ errors: { display_name: 'required', bio: 'tooLong', 'links.0': 'httpsOnly' } });
    expect(await updateProfile({ display_name: 'x'.repeat(61), links: [] })).toEqual({ errors: { display_name: 'tooLong' } });
    const six = Array.from({ length: 6 }, (_, i) => `https://l${i}.example`);
    expect(await updateProfile({ display_name: 'Noa', links: six })).toEqual({ errors: { links: 'tooMany' } });
  });

  it('only changes the signed-in user’s profile', async () => {
    current = other;
    expect(await updateProfile({ display_name: 'Other One', links: [] })).toEqual({ ok: true });
    const { data } = await admin.from('profiles').select('id, display_name').in('id', [owner.userId, other.userId]);
    expect(data!.find((p) => p.id === other.userId)!.display_name).toBe('Other One');
    expect(data!.find((p) => p.id === owner.userId)!.display_name).not.toBe('Other One');
  });
});
