import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, anonClient, appRow, signInAs, uniqueEmail } from '../helpers/db';

// Direct REST writes by a signed-in user must hit the same limits the zod schemas enforce.

type Authed = SupabaseClient & { userId: string };

let alice: Authed;
let bob: Authed;
let quiet: Authed; // owns no published app
const admin = adminClient();

beforeAll(async () => {
  alice = await signInAs(uniqueEmail('limits-alice'));
  bob = await signInAs(uniqueEmail('limits-bob'));
  quiet = await signInAs(uniqueEmail('limits-quiet'));
});

afterAll(async () => {
  for (const u of [alice, bob, quiet]) await admin.auth.admin.deleteUser(u.userId);
});

async function insertApp(overrides: Record<string, unknown> = {}) {
  return alice.from('apps').insert(appRow(alice.userId, overrides)).select('id, slug').single();
}

async function okApp(overrides: Record<string, unknown> = {}) {
  const { data, error } = await insertApp(overrides);
  expect(error).toBeNull();
  return data!;
}

describe('apps column limits', () => {
  const rejected: [string, Record<string, unknown>][] = [
    ['empty name', { name: '' }],
    ['name over 60', { name: 'x'.repeat(61) }],
    ['tagline over 80', { tagline: 'x'.repeat(81) }],
    ['description over 5000', { description: 'x'.repeat(5001) }],
    ['price_text over 60', { price_type: 'paid', price_text: 'x'.repeat(61) }],
    ['slug with bad characters', { slug: 'Bad Slug!' }],
    ['slug over 80', { slug: 'a'.repeat(81) }],
    ['more than 5 tags', { tags: ['a', 'b', 'c', 'd', 'e', 'f'] }],
    ['a tag over 30', { tags: ['x'.repeat(31)] }],
    ['an empty tag', { tags: [''] }],
    ['an unknown app language', { app_languages: ['en', 'xx'] }],
    ['more app languages than the form offers', { app_languages: ['en', 'he', 'ar', 'ru', 'es', 'fr', 'de', 'en'] }],
    ['app_url over 2048', { app_url: `https://example.com/${'x'.repeat(2048)}` }],
    ['icon_path outside a uuid folder', { icon_path: 'x/icon.png' }],
    ['icon_path with a subfolder', { icon_path: `${randomUUID()}/a/icon.png` }],
  ];

  for (const [label, overrides] of rejected) {
    it(`rejects ${label}`, async () => {
      const { error } = await insertApp(overrides);
      expect(error).not.toBeNull();
    });
  }

  it('rejects an icon_path in another user folder, or with ..', async () => {
    expect((await insertApp({ icon_path: `${bob.userId}/icon.png` })).error).not.toBeNull();
    expect((await insertApp({ icon_path: `${alice.userId}/..` })).error).not.toBeNull();
    expect((await insertApp({ icon_path: `${alice.userId}/a..b.png` })).error).not.toBeNull();
    const app = await okApp({ icon_path: `${alice.userId}/icon.png` });
    const upd = await alice.from('apps').update({ icon_path: `${bob.userId}/icon.png` }).eq('id', app.id).select();
    expect(upd.error).not.toBeNull();
  });

  it('accepts a listing at the limits', async () => {
    await okApp({
      name: 'x'.repeat(60),
      tagline: 'x'.repeat(80),
      description: 'x'.repeat(5000),
      price_type: 'paid',
      price_text: 'x'.repeat(60),
      tags: ['a', 'b', 'c', 'd', 'x'.repeat(30)],
      app_languages: ['en', 'he', 'ar', 'ru', 'es', 'fr', 'de'],
      icon_path: `${alice.userId}/${randomUUID()}.png`,
    });
  });

  it('rejects an oversized update too', async () => {
    const app = await okApp();
    const { error } = await alice.from('apps').update({ name: 'x'.repeat(61) }).eq('id', app.id).select();
    expect(error).not.toBeNull();
  });
});

describe('apps fields owners may not set', () => {
  it('rejects is_pwa on insert and any is_pwa change on update', async () => {
    expect((await insertApp({ is_pwa: true })).error).not.toBeNull();
    const app = await okApp();
    const upd = await alice.from('apps').update({ is_pwa: true }).eq('id', app.id).select();
    expect(upd.error).not.toBeNull();
    const { data } = await admin.from('apps').select('is_pwa').eq('id', app.id).single();
    expect(data?.is_pwa).toBe(false);
  });

  it('rejects a slug change after insert', async () => {
    const app = await okApp();
    const upd = await alice.from('apps').update({ slug: `${app.slug}-new` }).eq('id', app.id).select();
    expect(upd.error).not.toBeNull();
    const { data } = await admin.from('apps').select('slug').eq('id', app.id).single();
    expect(data?.slug).toBe(app.slug);
  });

  it('lets the service role set is_pwa', async () => {
    const app = await okApp();
    const { error } = await admin.from('apps').update({ is_pwa: true }).eq('id', app.id);
    expect(error).toBeNull();
  });
});

describe('app_screenshots path', () => {
  it('must be a file directly in the app owner folder', async () => {
    const app = await okApp();
    const shot = (path: string) => alice.from('app_screenshots').insert({ app_id: app.id, path, position: 0 });
    expect((await shot('x/a.png')).error).not.toBeNull();
    expect((await shot(`${bob.userId}/a.png`)).error).not.toBeNull();
    expect((await shot(`${alice.userId}/../a.png`)).error).not.toBeNull();
    expect((await shot(`${alice.userId}/..`)).error).not.toBeNull();
    expect((await shot(`${alice.userId}/a.png`)).error).toBeNull();
  });
});

describe('app_translations limits', () => {
  it('rejects oversized or empty text', async () => {
    const app = await okApp();
    const tr = (o: Record<string, unknown>) =>
      alice.from('app_translations').insert({ app_id: app.id, locale: 'he', name: 'שם', tagline: 'כותרת', description: '', ...o });
    expect((await tr({ name: '' })).error).not.toBeNull();
    expect((await tr({ name: 'x'.repeat(61) })).error).not.toBeNull();
    expect((await tr({ tagline: 'x'.repeat(81) })).error).not.toBeNull();
    expect((await tr({ description: 'x'.repeat(5001) })).error).not.toBeNull();
    expect((await tr({})).error).toBeNull();
  });
});

describe('profiles limits', () => {
  const update = (o: Record<string, unknown>) => alice.from('profiles').update(o).eq('id', alice.userId).select();
  const rejected: [string, Record<string, unknown>][] = [
    ['display_name over 60', { display_name: 'x'.repeat(61) }],
    ['bio over 300', { bio: 'x'.repeat(301) }],
    ['links that are not an array', { links: { url: 'https://a.example' } }],
    ['more than 5 links', { links: Array.from({ length: 6 }, (_, i) => `https://a${i}.example`) }],
    ['an http link', { links: ['http://a.example'] }],
    ['a non-string link', { links: [{ url: 'https://a.example' }] }],
    ['a javascript: link', { links: ['javascript:alert(1)'] }],
    ['an http avatar_url', { avatar_url: 'http://a.example/me.png' }],
  ];
  for (const [label, o] of rejected) {
    it(`rejects ${label}`, async () => {
      const { error } = await update(o);
      expect(error).not.toBeNull();
    });
  }

  it('accepts a profile at the limits', async () => {
    const { error } = await update({
      display_name: 'x'.repeat(60),
      bio: 'x'.repeat(300),
      links: Array.from({ length: 5 }, (_, i) => `https://a${i}.example`),
      avatar_url: 'https://a.example/me.png',
    });
    expect(error).toBeNull();
  });

  it('signup clamps a long Google name and drops a non-https avatar', async () => {
    const u = await signInAs(uniqueEmail('limits-long'), { full_name: 'n'.repeat(90), avatar_url: 'http://a.example/me.png' });
    const { data } = await admin.from('profiles').select('display_name, avatar_url').eq('id', u.userId).single();
    expect(data).toEqual({ display_name: 'n'.repeat(60), avatar_url: null });
    await admin.auth.admin.deleteUser(u.userId);
  });
});

describe('profiles read access', () => {
  it('shows only your own profile and profiles of builders with a published app', async () => {
    await okApp(); // alice has a published app
    const { data: draft } = await bob.from('apps').insert(appRow(bob.userId, { status: 'unpublished' })).select('id').single();
    expect(draft).not.toBeNull();
    const ids = [alice.userId, bob.userId, quiet.userId];

    const anon = await anonClient().from('profiles').select('id').in('id', ids);
    expect(anon.data?.map((r) => r.id)).toEqual([alice.userId]);

    const asQuiet = await quiet.from('profiles').select('id').in('id', ids);
    expect(asQuiet.data?.map((r) => r.id).sort()).toEqual([alice.userId, quiet.userId].sort());

    const asBob = await bob.from('profiles').select('id').in('id', ids);
    expect(asBob.data?.map((r) => r.id).sort()).toEqual([alice.userId, bob.userId].sort());
  });
});
