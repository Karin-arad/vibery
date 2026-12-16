import { beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, anonClient, appRow, signInAs, uniqueEmail } from '../helpers/db';

type Authed = SupabaseClient & { userId: string };

let alice: Authed;
let bob: Authed;
const admin = () => adminClient();

beforeAll(async () => {
  alice = await signInAs(uniqueEmail('alice'));
  bob = await signInAs(uniqueEmail('bob'));
});

async function createApp(owner: Authed, overrides: Record<string, unknown> = {}) {
  const { data, error } = await owner
    .from('apps')
    .insert(appRow(owner.userId, overrides))
    .select()
    .single();
  expect(error).toBeNull();
  return data!;
}

describe('apps read access', () => {
  it('anon reads published apps but not unpublished', async () => {
    const pub = await createApp(alice);
    const unpub = await createApp(alice, { status: 'unpublished' });
    const anon = anonClient();
    const { data } = await anon.from('apps').select('id').in('id', [pub.id, unpub.id]);
    expect(data?.map((r) => r.id)).toEqual([pub.id]);
  });

  it('owner sees own unpublished app, other users do not', async () => {
    const unpub = await createApp(alice, { status: 'unpublished' });
    const mine = await alice.from('apps').select('id').eq('id', unpub.id);
    const theirs = await bob.from('apps').select('id').eq('id', unpub.id);
    expect(mine.data).toHaveLength(1);
    expect(theirs.data).toHaveLength(0);
  });
});

describe('apps write access', () => {
  it('anon cannot insert an app', async () => {
    const { error } = await anonClient().from('apps').insert(appRow(alice.userId));
    expect(error).not.toBeNull();
  });

  it('user inserts own app; insert with another owner_id fails', async () => {
    await createApp(alice);
    const { error } = await alice.from('apps').insert(appRow(bob.userId));
    expect(error).not.toBeNull();
  });

  it("user cannot update someone else's app", async () => {
    const app = await createApp(alice);
    const { data } = await bob.from('apps').update({ name: 'Hacked' }).eq('id', app.id).select();
    expect(data).toHaveLength(0);
    const { data: fresh } = await admin().from('apps').select('name').eq('id', app.id).single();
    expect(fresh?.name).toBe(app.name);
  });

  it("user cannot delete someone else's app", async () => {
    const app = await createApp(alice);
    await bob.from('apps').delete().eq('id', app.id);
    const { data } = await admin().from('apps').select('id').eq('id', app.id);
    expect(data).toHaveLength(1);
  });

  it('owner can update and delete own app', async () => {
    const app = await createApp(alice);
    const upd = await alice.from('apps').update({ name: 'Renamed' }).eq('id', app.id).select();
    expect(upd.data?.[0]?.name).toBe('Renamed');
    expect(upd.data?.[0]?.updated_at >= app.updated_at).toBe(true);
    await alice.from('apps').delete().eq('id', app.id);
    const { data } = await admin().from('apps').select('id').eq('id', app.id);
    expect(data).toHaveLength(0);
  });

  it('owner cannot reassign an app to another owner', async () => {
    const app = await createApp(alice);
    const { error, data } = await alice
      .from('apps')
      .update({ owner_id: bob.userId })
      .eq('id', app.id)
      .select();
    expect(error !== null || data?.length === 0).toBe(true);
    const { data: fresh } = await admin().from('apps').select('owner_id').eq('id', app.id).single();
    expect(fresh?.owner_id).toBe(alice.userId);
  });

  it('owner cannot set status to hidden or is_promoted to true', async () => {
    const app = await createApp(alice);
    const hide = await alice.from('apps').update({ status: 'hidden' }).eq('id', app.id);
    expect(hide.error).not.toBeNull();
    const promote = await alice.from('apps').update({ is_promoted: true }).eq('id', app.id);
    expect(promote.error).not.toBeNull();
    const insHidden = await alice.from('apps').insert(appRow(alice.userId, { status: 'hidden' }));
    expect(insHidden.error).not.toBeNull();
    const insPromoted = await alice.from('apps').insert(appRow(alice.userId, { is_promoted: true }));
    expect(insPromoted.error).not.toBeNull();
    const { data } = await admin().from('apps').select('status,is_promoted').eq('id', app.id).single();
    expect(data).toEqual({ status: 'published', is_promoted: false });
  });

  it('owner cannot un-hide an app hidden by an admin', async () => {
    const app = await createApp(alice);
    const { error: hideErr } = await admin().from('apps').update({ status: 'hidden' }).eq('id', app.id);
    expect(hideErr).toBeNull();
    const unhide = await alice.from('apps').update({ status: 'published' }).eq('id', app.id);
    expect(unhide.error).not.toBeNull();
    const unpublish = await alice.from('apps').update({ status: 'unpublished' }).eq('id', app.id);
    expect(unpublish.error).not.toBeNull();
    const { data } = await admin().from('apps').select('status').eq('id', app.id).single();
    expect(data?.status).toBe('hidden');
    const anon = await anonClient().from('apps').select('id').eq('id', app.id);
    expect(anon.data).toHaveLength(0);
  });

  it('service role can hide and promote', async () => {
    const app = await createApp(alice);
    const { error } = await admin()
      .from('apps')
      .update({ status: 'hidden', is_promoted: true })
      .eq('id', app.id);
    expect(error).toBeNull();
  });

  it('requires slug and content_lang', async () => {
    const noSlug = await alice.from('apps').insert({ ...appRow(alice.userId), slug: null });
    expect(noSlug.error).not.toBeNull();
    const noLang = await alice.from('apps').insert({ ...appRow(alice.userId), content_lang: null });
    expect(noLang.error).not.toBeNull();
  });
});

describe('screenshots and translations', () => {
  it('are readable with the app, writable only by its owner', async () => {
    const pub = await createApp(alice);
    const unpub = await createApp(alice, { status: 'unpublished' });
    const ownerInsert = await alice
      .from('app_screenshots')
      .insert([
        { app_id: pub.id, path: `${alice.userId}/a.png`, position: 0 },
        { app_id: unpub.id, path: `${alice.userId}/b.png`, position: 0 },
      ]);
    expect(ownerInsert.error).toBeNull();
    const foreign = await bob
      .from('app_screenshots')
      .insert({ app_id: pub.id, path: `${bob.userId}/c.png`, position: 1 });
    expect(foreign.error).not.toBeNull();
    const anonInsert = await anonClient()
      .from('app_screenshots')
      .insert({ app_id: pub.id, path: 'x/d.png', position: 2 });
    expect(anonInsert.error).not.toBeNull();

    const anonRead = await anonClient()
      .from('app_screenshots')
      .select('app_id')
      .in('app_id', [pub.id, unpub.id]);
    expect(anonRead.data?.map((r) => r.app_id)).toEqual([pub.id]);

    const tr = { app_id: pub.id, locale: 'he', name: 'שם', tagline: 'כותרת', description: 'תיאור' };
    expect((await bob.from('app_translations').insert(tr)).error).not.toBeNull();
    expect((await alice.from('app_translations').insert(tr)).error).toBeNull();
    const anonTr = await anonClient().from('app_translations').select('name').eq('app_id', pub.id);
    expect(anonTr.data).toEqual([{ name: 'שם' }]);
    const foreignUpd = await bob
      .from('app_translations')
      .update({ name: 'x' })
      .eq('app_id', pub.id)
      .select();
    expect(foreignUpd.data).toHaveLength(0);
  });
});

describe('immutable columns and url checks', () => {
  it('forged created_at on insert is replaced with now', async () => {
    const app = await createApp(alice, { created_at: '2099-01-01T00:00:00Z' });
    expect(Math.abs(Date.now() - new Date(app.created_at).getTime())).toBeLessThan(60_000);
  });

  it('update cannot change id or created_at', async () => {
    const app = await createApp(alice);
    const { data } = await alice
      .from('apps')
      .update({ id: crypto.randomUUID(), created_at: '2099-01-01T00:00:00Z', name: 'Renamed' })
      .eq('id', app.id)
      .select()
      .single();
    expect(data?.id).toBe(app.id);
    expect(data?.created_at).toBe(app.created_at);
    expect(data?.name).toBe('Renamed');
  });

  it('profile created_at and id cannot be changed by the owner', async () => {
    const { data: before } = await admin().from('profiles').select('created_at').eq('id', alice.userId).single();
    await alice.from('profiles').update({ created_at: '2099-01-01T00:00:00Z' }).eq('id', alice.userId);
    const { data: after } = await admin().from('profiles').select('created_at').eq('id', alice.userId).single();
    expect(after?.created_at).toBe(before?.created_at);
  });

  it('rejects non-https app_url, payment_url and source_url', async () => {
    for (const field of ['app_url', 'payment_url', 'source_url']) {
      const { error } = await alice
        .from('apps')
        .insert(appRow(alice.userId, { [field]: 'javascript:alert(1)' }));
      expect(error, field).not.toBeNull();
    }
  });
});

describe('profiles', () => {
  it('signup creates a profile row', async () => {
    const email = uniqueEmail('carol');
    const carol = await signInAs(email, { full_name: 'Carol Builder', avatar_url: 'https://x/a.png' });
    const { data } = await admin().from('profiles').select('*').eq('id', carol.userId).single();
    expect(data?.display_name).toBe('Carol Builder');
    expect(data?.avatar_url).toBe('https://x/a.png');
  });

  it('signup without a name does not leak the email local part', async () => {
    const email = uniqueEmail('dave');
    const dave = await signInAs(email);
    const { data } = await admin().from('profiles').select('display_name').eq('id', dave.userId).single();
    expect(data?.display_name).toBe('Maker');
  });

  it('a builder profile (alice has published apps) is publicly readable but only self-updatable', async () => {
    const anon = await anonClient().from('profiles').select('id').eq('id', alice.userId);
    expect(anon.data).toHaveLength(1);
    const own = await alice.from('profiles').update({ bio: 'hi' }).eq('id', alice.userId).select();
    expect(own.data?.[0]?.bio).toBe('hi');
    const other = await alice.from('profiles').update({ bio: 'pwned' }).eq('id', bob.userId).select();
    expect(other.data).toHaveLength(0);
    const insert = await alice.from('profiles').insert({ id: crypto.randomUUID(), display_name: 'x' });
    expect(insert.error).not.toBeNull();
  });
});

describe('categories seed', () => {
  it('seed has 10 categories with he labels', async () => {
    const { data, error } = await anonClient().from('categories').select('*').order('sort');
    expect(error).toBeNull();
    expect(data?.map((c) => c.slug)).toEqual([
      'productivity', 'writing', 'ai', 'education', 'design',
      'games', 'health', 'developer-tools', 'finance', 'other',
    ]);
    for (const c of data!) {
      expect(c.label_en).toBeTruthy();
      expect(c.label_he).toMatch(/[֐-׿]/);
    }
  });

  it('categories are read-only for users', async () => {
    await alice.from('categories').update({ label_en: 'x' }).eq('slug', 'ai');
    const { data } = await admin().from('categories').select('label_en').eq('slug', 'ai').single();
    expect(data?.label_en).toBe('AI');
    const ins = await alice.from('categories').insert({ slug: 'zzz', label_en: 'z', label_he: 'ז', sort: 99 });
    expect(ins.error).not.toBeNull();
  });
});

describe('storage app-media', () => {
  const file = new Blob(['x'], { type: 'image/png' });

  it('allows writes only under own uid folder; reads are public', async () => {
    const own = await alice.storage.from('app-media').upload(`${alice.userId}/t-${Date.now()}.png`, file);
    expect(own.error).toBeNull();
    const foreign = await alice.storage.from('app-media').upload(`${bob.userId}/t-${Date.now()}.png`, file);
    expect(foreign.error).not.toBeNull();
    const anon = await anonClient().storage.from('app-media').upload(`${alice.userId}/z.png`, file);
    expect(anon.error).not.toBeNull();
    const pub = anonClient().storage.from('app-media').getPublicUrl(own.data!.path).data.publicUrl;
    const res = await fetch(pub);
    expect(res.status).toBe(200);
  });

  it('owner can replace and delete own files; others cannot', async () => {
    const path = `${alice.userId}/own-${Date.now()}.png`;
    const bucket = (c: Authed) => c.storage.from('app-media');
    expect((await bucket(alice).upload(path, file)).error).toBeNull();

    const overwrite = await bucket(alice).upload(path, new Blob(['yy'], { type: 'image/png' }), { upsert: true });
    expect(overwrite.error).toBeNull();

    const bobOverwrite = await bucket(bob).upload(path, file, { upsert: true });
    expect(bobOverwrite.error).not.toBeNull();
    await bucket(bob).remove([path]);
    const listing = async () =>
      (await admin().storage.from('app-media').list(alice.userId)).data?.map((o) => o.name) ?? [];
    const name = path.split('/')[1];
    expect(await listing()).toContain(name);

    await bucket(alice).remove([path]);
    expect(await listing()).not.toContain(name);
  });

  it('rejects disallowed mime types', async () => {
    const res = await alice.storage
      .from('app-media')
      .upload(`${alice.userId}/x-${Date.now()}.html`, new Blob(['<b>'], { type: 'text/html' }));
    expect(res.error).not.toBeNull();
  });
});
