import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { adminClient, anonClient, appRow, signInAs, uniqueEmail } from '../helpers/db';
import { searchApps } from '@/lib/catalog/search';

vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));

const admin = adminClient();
const anon = anonClient();
const run = randomUUID().slice(0, 8);
const category = `cat-${run}`;
const ids: string[] = [];
let ownerId: string;
const search = (p: Parameters<typeof searchApps>[0]) => searchApps({ category, ...p }, anon);
const slugs = (r: { items: { slug: string }[] }) => r.items.map((i) => i.slug);

async function seed(overrides: Record<string, unknown>) {
  const { data, error } = await admin
    .from('apps')
    .insert(appRow(ownerId, { category, ...overrides }))
    .select('id, slug')
    .single();
  expect(error).toBeNull();
  ids.push(data!.id);
  return data!;
}

function day(offset: number) {
  return new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
}

async function open(appId: string, visitor: string, daysAgo: number) {
  const { error } = await admin
    .from('app_opens')
    .insert({ app_id: appId, visitor_hash: visitor, day: day(daysAgo) });
  expect(error).toBeNull();
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321');
  ownerId = (await signInAs(uniqueEmail('search'))).userId;
  const { error } = await admin
    .from('categories')
    .insert({ slug: category, label_en: category, label_he: category, sort: 999 });
  expect(error).toBeNull();
});

afterAll(async () => {
  if (ids.length) await admin.from('apps').delete().in('id', ids);
  await admin.from('categories').delete().eq('slug', category);
  vi.unstubAllEnvs();
});

describe('searchApps', () => {
  it('finds a Hebrew query in a Hebrew description, and via a translation of an English app', async () => {
    const he = await seed({ content_lang: 'he', name: 'מחברת', tagline: 'כלי', description: 'עזרה עם כתיבה יומית' });
    const en = await seed({ name: 'Notepad', tagline: 'Notes', description: 'Plain notes' });
    await admin.from('app_translations').insert({
      app_id: en.id, locale: 'he', name: 'פנקס', tagline: 'הערות', description: 'כתיבה מהירה',
    });
    await seed({ name: 'Other', tagline: 'Nothing', description: 'Unrelated' });
    const r = await search({ q: 'כתיבה' });
    expect(slugs(r).sort()).toEqual([he.slug, en.slug].sort());
    expect(r.total).toBe(2);
  });

  it('matches an English name prefix (writ -> Writing Buddy) and escapes LIKE wildcards', async () => {
    const wb = await seed({ name: 'Writing Buddy', tagline: 'Helper', description: 'x' });
    expect(slugs(await search({ q: 'writ' }))).toContain(wb.slug);
    expect((await search({ q: '%' })).items).toHaveLength(0);
    expect((await search({ q: '_' })).items).toHaveLength(0);
  });

  it('combines category, price and lang filters with AND', async () => {
    const hit = await seed({ name: 'Zeta Hit', price_type: 'paid', content_lang: 'he' });
    await seed({ name: 'Zeta Free', price_type: 'free', content_lang: 'he' });
    await seed({ name: 'Zeta En', price_type: 'paid', content_lang: 'en' });
    const r = await search({ q: 'zeta', price: 'paid', lang: 'he' });
    expect(slugs(r)).toEqual([hit.slug]);
    expect((await searchApps({ q: 'zeta', category: 'nope', price: 'paid', lang: 'he' }, anon)).items).toHaveLength(0);
  });

  it('sorts popular by visitors in the last 30 days, ignoring older opens', async () => {
    const a = await seed({ name: 'Pop A' });
    const b = await seed({ name: 'Pop B' });
    const c = await seed({ name: 'Pop C' });
    await open(b.id, 'v1', 2);
    await open(b.id, 'v2', 29);
    await open(a.id, 'v1', 1);
    for (const v of ['o1', 'o2', 'o3']) await open(a.id, v, 31); // outside the window
    const r = await search({ q: 'pop', sort: 'popular' });
    expect(slugs(r)).toEqual([b.slug, a.slug, c.slug]);
    expect(r.items.find((i) => i.slug === a.slug)!.usage).toBeNull(); // 4 opens: below display threshold
  });

  it('sorts new by created_at desc and never returns hidden or unpublished apps', async () => {
    const old = await seed({ name: 'Fresh Old' });
    await admin.from('apps').update({ created_at: '2020-01-01T00:00:00Z' }).eq('id', old.id);
    const recent = await seed({ name: 'Fresh Recent' });
    await seed({ name: 'Fresh Hidden', status: 'hidden' });
    await seed({ name: 'Fresh Draft', status: 'unpublished' });
    const r = await search({ q: 'fresh', sort: 'new' });
    expect(slugs(r)).toEqual([recent.slug, old.slug]);
    expect(slugs(await search({ q: 'fresh', sort: 'top' }))).toEqual([recent.slug, old.slug]);
  });

  it('ranks by relevance when q is given without sort, and builds icon URLs', async () => {
    const weak = await seed({ name: 'Other thing', tagline: 'meh', description: 'mentions gizmo here', icon_path: null });
    const strong = await seed({ name: 'Gizmo', tagline: 'Gizmo tool', description: 'x', icon_path: `${ownerId}/icon one.png` });
    const r = await search({ q: 'gizmo' });
    expect(slugs(r)).toEqual([strong.slug, weak.slug]);
    expect(r.items[0].iconUrl).toBe(`http://localhost:54321/storage/v1/object/public/app-media/${ownerId}/icon%20one.png`);
    expect(r.items[1].iconUrl).toBeNull();
    expect(r.items[0]).toMatchObject({ ratingAvg: null, ratingCount: 0 });
  });

  it('paginates 24 per page with a correct total', async () => {
    const cat2 = `cat2-${run}`;
    await admin.from('categories').insert({ slug: cat2, label_en: cat2, label_he: cat2, sort: 999 });
    const rows = Array.from({ length: 30 }, (_, i) =>
      appRow(ownerId, { category: cat2, name: `Page ${i}`, created_at: new Date(Date.now() - i * 1000).toISOString() }),
    );
    const { data, error } = await admin.from('apps').insert(rows).select('id');
    expect(error).toBeNull();
    ids.push(...data!.map((d) => d.id));
    const p1 = await searchApps({ category: cat2, sort: 'new' }, anon);
    const p2 = await searchApps({ category: cat2, sort: 'new', page: 2 }, anon);
    expect(p1.items).toHaveLength(24);
    expect(p2.items).toHaveLength(6);
    expect(p1.total).toBe(30);
    expect(p2.total).toBe(30);
    expect(new Set([...slugs(p1), ...slugs(p2)]).size).toBe(30);
    await admin.from('apps').delete().in('id', data!.map((d) => d.id));
    await admin.from('categories').delete().eq('slug', cat2);
  });

  it('shows the locale translation on cards, filters by owner, and carries builder and date', async () => {
    const other = (await signInAs(uniqueEmail('search-other'), { full_name: 'Other Maker' })).userId;
    const mine = await seed({ name: 'Owner Notes', tagline: 'Original tagline', content_lang: 'en' });
    const theirs = await seed({ name: 'Owner Theirs', owner_id: other });
    await admin.from('app_translations').insert({
      app_id: mine.id, locale: 'he', name: 'פתקים', tagline: 'תיאור קצר', description: '',
    });
    const he = await search({ q: 'owner', locale: 'he', owner: ownerId });
    expect(slugs(he)).toEqual([mine.slug]);
    expect(he.items[0]).toMatchObject({ name: 'פתקים', tagline: 'תיאור קצר', contentLang: 'he', builderId: ownerId });
    expect(typeof he.items[0].builderName).toBe('string');
    expect(Number.isNaN(Date.parse(he.items[0].createdAt))).toBe(false);
    const en = await search({ q: 'owner', locale: 'en', owner: other });
    expect(slugs(en)).toEqual([theirs.slug]);
    expect(en.items[0]).toMatchObject({ name: 'Owner Theirs', contentLang: 'en', builderName: 'Other Maker' });
    await admin.from('apps').delete().eq('id', theirs.id);
    await admin.auth.admin.deleteUser(other);
  });

  it('rejects invalid page and sort', async () => {
    await expect(searchApps({ page: 0 }, anon)).rejects.toBeTruthy();
    await expect(searchApps({ sort: 'bogus' as never }, anon)).rejects.toBeTruthy();
  });
});
