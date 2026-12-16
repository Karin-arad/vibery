import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { adminClient, anonClient, appRow, signInAs, uniqueEmail } from '../helpers/db';
import { appJsonLd, getAppBySlug, parsePrice, type AppDetail } from '@/lib/catalog/app';

vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));

const admin = adminClient();
const anon = anonClient();
const ids: string[] = [];
let ownerId: string;
let enApp: { id: string; slug: string };
let heApp: { id: string; slug: string };
let draft: { id: string; slug: string };

async function seed(overrides: Record<string, unknown>) {
  const { data, error } = await admin
    .from('apps')
    .insert(appRow(ownerId, overrides))
    .select('id, slug')
    .single();
  expect(error).toBeNull();
  ids.push(data!.id);
  return data as { id: string; slug: string };
}

async function opens(appId: string, n: number) {
  const day = new Date().toISOString().slice(0, 10);
  const rows = Array.from({ length: n }, () => ({ app_id: appId, visitor_hash: randomUUID(), day }));
  const { error } = await admin.from('app_opens').insert(rows);
  expect(error).toBeNull();
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://vibery.test');
  ownerId = (await signInAs(uniqueEmail('app'), { full_name: 'Noa Baker' })).userId;
  enApp = await seed({
    name: 'Pocket Poet',
    tagline: 'Write a poem, one line at a time',
    description: 'You write the first line.',
    category: 'writing',
    tags: ['poetry', 'ai'],
    icon_path: `${ownerId}/icon.png`,
    is_pwa: true,
    app_languages: ['en', 'he'],
    price_type: 'paid',
    price_text: '$4',
    payment_url: 'https://pay.example.com/poet',
  });
  await admin.from('app_screenshots').insert([
    { app_id: enApp.id, path: `${ownerId}/second.png`, position: 2 },
    { app_id: enApp.id, path: `${ownerId}/first.png`, position: 1 },
  ]);
  await admin.from('app_translations').insert({
    app_id: enApp.id, locale: 'he', name: 'משורר כיס', tagline: 'שיר שורה אחרי שורה', description: 'אתם כותבים את השורה הראשונה.',
  });
  heApp = await seed({ name: 'מחברת', tagline: 'יומן כתיבה', description: 'תיאור בעברית', content_lang: 'he' });
  draft = await seed({ status: 'unpublished' });
  await opens(enApp.id, 12);
  await opens(heApp.id, 3);
});

afterAll(async () => {
  if (ids.length) await admin.from('apps').delete().in('id', ids);
  await admin.auth.admin.deleteUser(ownerId);
  vi.unstubAllEnvs();
});

describe('getAppBySlug', () => {
  it('returns the original content with its language, ordered screenshots, builder and usage', async () => {
    const app = (await getAppBySlug(enApp.slug, 'en', anon))!;
    expect(app).toMatchObject({
      id: enApp.id,
      slug: enApp.slug,
      locale: 'en',
      name: 'Pocket Poet',
      tagline: 'Write a poem, one line at a time',
      description: 'You write the first line.',
      contentLang: 'en',
      originalLang: 'en',
      category: 'writing',
      tags: ['poetry', 'ai'],
      isPwa: true,
      appLanguages: ['en', 'he'],
      priceType: 'paid',
      priceText: '$4',
      paymentUrl: 'https://pay.example.com/poet',
      usage: '10+',
      builder: { id: ownerId, name: 'Noa Baker' },
    });
    expect(app.iconUrl).toBe(`http://localhost:54321/storage/v1/object/public/app-media/${ownerId}/icon.png`);
    expect(app.screenshots.map((s) => s.split('/').pop())).toEqual(['first.png', 'second.png']);
  });

  it('applies the translation for the requested locale', async () => {
    const app = (await getAppBySlug(enApp.slug, 'he', anon))!;
    expect(app).toMatchObject({ name: 'משורר כיס', description: 'אתם כותבים את השורה הראשונה.', contentLang: 'he', originalLang: 'en' });
  });

  it('falls back to the original language when there is no translation, and hides usage below 10', async () => {
    const app = (await getAppBySlug(heApp.slug, 'en', anon))!;
    expect(app).toMatchObject({ name: 'מחברת', contentLang: 'he', usage: null, iconUrl: null, screenshots: [] });
  });

  it('returns null for unpublished and unknown apps', async () => {
    expect(await getAppBySlug(draft.slug, 'en', anon)).toBeNull();
    expect(await getAppBySlug('no-such-app-xyz', 'en', anon)).toBeNull();
  });

  it('app_opens_total counts only published apps and anon still cannot read raw stats', async () => {
    await opens(draft.id, 20);
    expect((await anon.rpc('app_opens_total', { p_slug: draft.slug })).data).toBe(0);
    expect((await anon.rpc('app_opens_total', { p_slug: enApp.slug })).data).toBe(12);
    expect((await anon.from('app_stats').select('*')).error).not.toBeNull();
    expect((await anon.from('app_opens').select('*')).error).not.toBeNull();
  });
});

function detail(overrides: Partial<AppDetail> = {}): AppDetail {
  return {
    id: 'id-1',
    slug: 'pocket-poet',
    locale: 'en',
    name: 'Pocket Poet',
    tagline: 'Write a poem',
    description: 'Long description',
    contentLang: 'en',
    descriptionLang: 'en',
    originalLang: 'en',
    iconUrl: 'https://cdn.test/icon.png',
    screenshots: ['https://cdn.test/1.png'],
    category: 'writing',
    tags: [],
    priceType: 'free',
    priceText: null,
    paymentUrl: null,
    appLanguages: [],
    sourceUrl: null,
    isPwa: false,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    usage: null,
    ratingAvg: null,
    ratingCount: 0,
    builder: { id: 'b-1', name: 'Noa', avatarUrl: null },
    ...overrides,
  };
}

describe('appJsonLd', () => {
  it('describes a free app as a SoftwareApplication with price "0"', () => {
    const ld = appJsonLd(detail()) as Record<string, any>;
    expect(ld).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Pocket Poet',
      description: 'Write a poem',
      operatingSystem: 'Web',
      url: 'https://vibery.test/en/apps/pocket-poet',
      image: 'https://cdn.test/icon.png',
      inLanguage: 'en',
      offers: { '@type': 'Offer', price: '0' },
      author: { '@type': 'Person', name: 'Noa', url: 'https://vibery.test/en/builders/b-1' },
    });
    expect(ld.offers.priceCurrency).toBeUndefined();
    expect(ld.aggregateRating).toBeUndefined();
  });

  it('gives freemium apps price "0"', () => {
    expect((appJsonLd(detail({ priceType: 'freemium', priceText: '$3/mo for Pro' })) as any).offers.price).toBe('0');
  });

  it('includes priceCurrency for a paid app only when the price text parses', () => {
    const paid = appJsonLd(detail({ priceType: 'paid', priceText: '$4', paymentUrl: 'https://pay.test' })) as any;
    expect(paid.offers).toMatchObject({ '@type': 'Offer', price: '4', priceCurrency: 'USD', url: 'https://pay.test' });
    const vague = appJsonLd(detail({ priceType: 'paid', priceText: 'Pay what you want' })) as any;
    expect(vague.offers?.priceCurrency).toBeUndefined();
    expect(vague.offers?.price).toBeUndefined();
  });
});

describe('parsePrice', () => {
  it.each([
    ['$4', { amount: '4', currency: 'USD' }],
    ['$2/mo', { amount: '2', currency: 'USD' }],
    ['₪15 לחודש', { amount: '15', currency: 'ILS' }],
    ['12.50 EUR', { amount: '12.50', currency: 'EUR' }],
    ['€3,99', { amount: '3.99', currency: 'EUR' }],
    ['20 ש"ח', { amount: '20', currency: 'ILS' }],
    ['£5 once', { amount: '5', currency: 'GBP' }],
  ])('%s', (text, expected) => {
    expect(parsePrice(text)).toEqual(expected);
  });

  it.each(['Pay what you want', '', '5', 'From 3 to 9 USD'])('rejects %j', (text) => {
    expect(parsePrice(text)).toBeNull();
  });
});
