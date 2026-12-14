import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { displayCount } from '@/lib/usage/display';

export type SearchParams = {
  q?: string;
  category?: string;
  price?: 'free' | 'paid' | 'freemium';
  lang?: 'en' | 'he';
  sort?: 'popular' | 'new' | 'top';
  page?: number;
};

export type AppCard = {
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  category: string;
  priceType: 'free' | 'paid' | 'freemium';
  priceText: string | null;
  contentLang: 'en' | 'he';
  usage: string | null;
  ratingAvg: number | null;
  ratingCount: number;
};

export const PAGE_SIZE = 24;

function iconUrl(iconPath: string | null): string | null {
  if (!iconPath) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');
  const encoded = iconPath.split('/').map(encodeURIComponent).join('/');
  return `${base}/storage/v1/object/public/app-media/${encoded}`;
}

/** Searches published apps; pass `client` to override the cookie-bound server client (tests). */
export async function searchApps(
  params: SearchParams = {},
  client?: SupabaseClient,
): Promise<{ items: AppCard[]; total: number }> {
  const db = client ?? (await createServerClient());
  const { data, error } = await db.rpc('search_apps', {
    p_q: params.q,
    p_category: params.category,
    p_price: params.price,
    p_lang: params.lang,
    p_sort: params.sort,
    p_page: params.page ?? 1,
  });
  if (error) throw error;

  const rows = (data ?? []) as Array<{
    slug: string;
    name: string;
    tagline: string;
    icon_path: string | null;
    category: string;
    price_type: AppCard['priceType'];
    price_text: string | null;
    content_lang: AppCard['contentLang'];
    opens_total: number;
    total_count: number;
  }>;

  return {
    items: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      tagline: r.tagline,
      iconUrl: iconUrl(r.icon_path),
      category: r.category,
      priceType: r.price_type,
      priceText: r.price_text,
      contentLang: r.content_lang,
      usage: displayCount(Number(r.opens_total)),
      ratingAvg: null,
      ratingCount: 0,
    })),
    total: rows.length ? Number(rows[0].total_count) : 0,
  };
}
