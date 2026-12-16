import { randomUUID } from 'node:crypto';
import { chromium, type FullConfig } from '@playwright/test';
import { adminClient } from '../tests/helpers/db';
import type { FixtureApp, Fixtures } from './fixtures';

type Seed = {
  key: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  color: string;
  price_type?: 'free' | 'paid' | 'freemium';
  price_text?: string;
  payment_url?: string;
  content_lang?: 'en' | 'he';
  status?: 'published' | 'unpublished';
  is_pwa?: boolean;
  tags?: string[];
  app_languages?: string[];
  daysOld?: number;
  opens?: number;
  screenshots?: number;
  translation?: { locale: 'en' | 'he'; name: string; tagline: string; description: string };
  /** A drawn icon (HTML body), instead of the default letter tile. */
  iconHtml?: string;
};

// App colours are the fixtures' own (builders' icons), not Vibery UI colours.
const SEEDS: Seed[] = [
  {
    key: 'poet', name: 'Pocket Poet', tagline: 'Write a poem with AI, one line at a time', color: '#FFB4A2',
    description:
      'You write the first line, Pocket Poet suggests the next three, and you pick, change or ignore them. It keeps your rhyme scheme, counts syllables for haiku, and saves every draft so you can come back to it.',
    category: 'writing', is_pwa: true, tags: ['poetry', 'haiku'], app_languages: ['en', 'he'], opens: 12, screenshots: 3,
    // A pictorial icon, not a letter, so the hero's tunnel visibly draws real icon images.
    iconHtml: `<div style="width:256px;height:256px;background:radial-gradient(circle at 30% 25%,#FFE3D6,#FFB4A2 55%,#E9806B)">
      <svg style="display:block" width="256" height="256" viewBox="0 0 256 256"><path d="M188 40c-58 10-104 58-116 128l-16 44 12 4 18-42c58-10 98-56 102-134z" fill="#fff"/>
      <path d="M180 56C140 80 104 122 86 170" stroke="#E9806B" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="70" cy="214" r="12" fill="#2A1712"/></svg></div>`,
    daysOld: 0, // newest, so it leads the Fresh shelf even with other local data
    translation: {
      locale: 'he', name: 'משורר כיס', tagline: 'כותבים שיר ביחד עם AI, שורה אחרי שורה',
      description: 'אתם כותבים את השורה הראשונה, משורר כיס מציע את שלוש הבאות, ואתם בוחרים, משנים או מתעלמים. שומר על החריזה, סופר הברות להייקו, ושומר כל טיוטה.',
    },
  },
  {
    key: 'pantry', name: 'Pixel Pantry', tagline: 'Turn any photo into a colour palette for your brand', color: '#FFD36E',
    description: 'Drop in a photo and get five colours that work together, with hex codes ready to copy.',
    category: 'design', price_type: 'paid', price_text: '$4', payment_url: 'https://example.com/pay/pixel-pantry', opens: 3,
  },
  {
    key: 'ink', name: 'Ink Ledger', tagline: 'A quiet journal that keeps your streak', color: '#C9B6FF',
    description: 'One prompt a day and a calendar of the days you wrote.', category: 'writing',
    price_type: 'paid', price_text: '₪15 לחודש', daysOld: 40, opens: 60,
  },
  {
    key: 'remix', name: 'Recipe Remix', tagline: 'Paste a recipe, get it scaled and translated', color: '#FFC48A',
    description: 'Scales any recipe up or down and converts cups to grams.', category: 'ai',
  },
  {
    key: 'hebrew', name: 'מחברת מתכונים', tagline: 'מדביקים מתכון ומקבלים אותו מוכפל ומתורגם', color: '#9EC5FF',
    description: 'מחברת מתכונים שומרת את כל המתכונים שלכם במקום אחד, מכפילה כמויות ומתרגמת יחידות מידה.',
    category: 'writing', content_lang: 'he', screenshots: 2,
  },
  {
    key: 'draft', name: 'Secret Draft', tagline: 'Not ready yet', color: '#E8DCCB',
    description: 'Unpublished.', category: 'writing', status: 'unpublished',
  },
  {
    key: 'focus', name: 'Focus Oven', tagline: 'A timer that bakes a pastry while you focus', color: '#B4C7FF',
    description: 'Pomodoro with a croissant that browns as you work.', category: 'productivity',
    price_type: 'paid', price_text: '$2/mo', daysOld: 60, opens: 140,
  },
  {
    key: 'calm', name: 'Calm Crumbs', tagline: 'Two-minute breathing breaks with soft sounds', color: '#FFB8E0',
    description: 'Breathe in, breathe out, with a soft oven hum.', category: 'health', daysOld: 30, opens: 55,
  },
  {
    key: 'budget', name: 'Budget Bun', tagline: 'Split bills with friends without the awkward math', color: '#A6E3D0',
    description: 'Add who paid what; it tells everyone who owes whom.', category: 'finance', price_type: 'freemium', opens: 25,
  },
];

async function renderImages(seeds: Seed[]) {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const out = new Map<string, Buffer>();
  for (const s of seeds) {
    const letter = [...s.name][0];
    await page.setViewportSize({ width: 256, height: 256 });
    await page.setContent(
      `<body style="margin:0">${s.iconHtml ?? `<div style="width:256px;height:256px;background:${s.color};display:flex;align-items:center;justify-content:center;font:800 130px system-ui,sans-serif;color:#2A1712">${letter}</div>`}</body>`,
    );
    out.set(`${s.key}/icon`, await page.screenshot());
    for (let i = 0; i < (s.screenshots ?? 0); i++) {
      await page.setViewportSize({ width: 390, height: 780 });
      const widths = [80, 62, 74, 55, 68].map((w) => (w + i * 7) % 90);
      await page.setContent(
        `<body style="margin:0;background:#fff;font-family:system-ui"><div style="padding:28px;display:flex;flex-direction:column;gap:18px;height:780px;box-sizing:border-box">
        <div style="height:28px;width:45%;border-radius:10px;background:${s.color}"></div>
        <div style="height:220px;border-radius:18px;background:${s.color}33"></div>
        ${widths.map((w) => `<div style="height:16px;width:${w}%;border-radius:8px;background:#E8DCCB"></div>`).join('')}
        <div style="margin-top:auto;height:56px;width:60%;border-radius:999px;background:${s.color}"></div></div></body>`,
      );
      out.set(`${s.key}/shot-${i}`, await page.screenshot());
    }
  }
  await browser.close();
  return out;
}

export default async function globalSetup(_config: FullConfig) {
  const admin = adminClient();
  const run = randomUUID().slice(0, 6);
  const builderName = 'Karin Baker';
  const builderBio = 'I bake small web apps for writers and cooks.';

  const { data: created, error: userError } = await admin.auth.admin.createUser({
    email: `e2e-${run}@example.test`,
    password: `pw-${randomUUID()}`,
    email_confirm: true,
    user_metadata: { full_name: builderName },
  });
  if (userError) throw userError;
  const builderId = created.user.id;
  const paths: string[] = [];

  async function cleanup() {
    if (paths.length) await admin.storage.from('app-media').remove(paths);
    await admin.auth.admin.deleteUser(builderId); // cascades to profile, apps, screenshots, opens
  }

  try {
    // Links as the profile form saves them: the DB accepts only https URL strings.
    const { error: profileError } = await admin
      .from('profiles')
      .update({ bio: builderBio, links: ['https://example.com/karin'] })
      .eq('id', builderId);
    if (profileError) throw profileError;

    const images = await renderImages(SEEDS);
    const upload = async (path: string, body: Buffer) => {
      const { error } = await admin.storage.from('app-media').upload(path, body, { contentType: 'image/png', upsert: true });
      if (error) throw error;
      paths.push(path);
      return path;
    };

    const apps: Record<string, FixtureApp & { description?: string }> = {};
    const day = new Date().toISOString().slice(0, 10);
    for (const s of SEEDS) {
      const slug = `${s.name.match(/[a-z]+/gi)?.join('-').toLowerCase() || 'hebrew-app'}-${run}`;
      const appUrl = `https://example.com/apps/${slug}`;
      const iconPath = await upload(`${builderId}/${slug}-icon.png`, images.get(`${s.key}/icon`)!);
      const { data: app, error } = await admin
        .from('apps')
        .insert({
          owner_id: builderId,
          slug,
          name: s.name,
          tagline: s.tagline,
          description: s.description,
          category: s.category,
          tags: s.tags ?? [],
          icon_path: iconPath,
          app_url: appUrl,
          price_type: s.price_type ?? 'free',
          price_text: s.price_text ?? null,
          payment_url: s.payment_url ?? null,
          app_languages: s.app_languages ?? [],
          content_lang: s.content_lang ?? 'en',
          is_pwa: s.is_pwa ?? false,
          status: s.status ?? 'published',
          created_at: new Date(Date.now() - (s.daysOld ?? 1) * 86_400_000).toISOString(),
        })
        .select('id')
        .single();
      if (error) throw error;

      const shots = [];
      for (let i = 0; i < (s.screenshots ?? 0); i++) {
        const path = await upload(`${builderId}/${slug}-shot-${i}.png`, images.get(`${s.key}/shot-${i}`)!);
        shots.push({ app_id: app.id, path, position: i });
      }
      if (shots.length) {
        const { error: shotError } = await admin.from('app_screenshots').insert(shots);
        if (shotError) throw shotError;
      }
      if (s.translation) {
        const { error: trError } = await admin.from('app_translations').insert({ app_id: app.id, ...s.translation });
        if (trError) throw trError;
      }
      if (s.opens) {
        const rows = Array.from({ length: s.opens }, () => ({ app_id: app.id, visitor_hash: randomUUID(), day }));
        const { error: openError } = await admin.from('app_opens').insert(rows);
        if (openError) throw openError;
      }
      apps[s.key] = { slug, name: s.name, appUrl, ...(s.key === 'hebrew' ? { description: s.description } : {}) };
    }

    const value: Fixtures = { builderId, builderName, builderBio, apps: apps as Fixtures['apps'] };
    process.env.E2E_FIXTURES = JSON.stringify(value);
  } catch (e) {
    await cleanup();
    throw e;
  }

  return cleanup;
}
