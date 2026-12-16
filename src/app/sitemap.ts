import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { siteUrl } from '@/lib/site';
import { createPublicClient } from '@/lib/supabase/public';

export const dynamic = 'force-dynamic';

const BATCH = 1000;

async function publishedApps() {
  const db = createPublicClient();
  const rows: { slug: string; updated_at: string }[] = [];
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await db
      .from('apps')
      .select('slug, updated_at')
      .eq('status', 'published')
      .order('created_at')
      .order('id')
      .range(from, from + BATCH - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < BATCH) return rows;
  }
}

/** Home, browse and every published app, each in both locales with hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = siteUrl();
  const entries = (path: string, lastModified?: string) =>
    routing.locales.map((locale) => ({
      url: `${site}/${locale}${path}`,
      ...(lastModified ? { lastModified } : {}),
      alternates: { languages: Object.fromEntries(routing.locales.map((l) => [l, `${site}/${l}${path}`])) },
    }));
  const apps = await publishedApps();
  return [...entries(''), ...entries('/apps'), ...apps.flatMap((a) => entries(`/apps/${a.slug}`, a.updated_at))];
}
