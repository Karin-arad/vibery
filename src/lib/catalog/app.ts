import type { SupabaseClient } from '@supabase/supabase-js';
import type { Locale } from '@/i18n/routing';
import { mediaUrl } from '@/lib/catalog/media';
import { siteUrl } from '@/lib/site';
import { createServerClient } from '@/lib/supabase/server';
import { displayCount } from '@/lib/usage/display';

export type AppDetail = {
  id: string;
  slug: string;
  /** The locale the page is rendered in. */
  locale: Locale;
  name: string;
  tagline: string;
  description: string;
  /** Language of name/tagline/description as returned (the translation's, or the original). */
  contentLang: Locale;
  /** Language of the description (the original's when the translation has none). */
  descriptionLang: Locale;
  /** Language the builder wrote the listing in. */
  originalLang: Locale;
  iconUrl: string | null;
  screenshots: string[];
  category: string;
  tags: string[];
  priceType: 'free' | 'paid' | 'freemium';
  priceText: string | null;
  paymentUrl: string | null;
  appLanguages: string[];
  sourceUrl: string | null;
  isPwa: boolean;
  createdAt: string;
  updatedAt: string;
  usage: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  builder: { id: string; name: string; avatarUrl: string | null };
};

type Row = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  tags: string[];
  icon_path: string | null;
  price_type: AppDetail['priceType'];
  price_text: string | null;
  payment_url: string | null;
  app_languages: string[];
  source_url: string | null;
  content_lang: Locale;
  is_pwa: boolean;
  created_at: string;
  updated_at: string;
  profiles: { id: string; display_name: string; avatar_url: string | null } | null;
  app_screenshots: { path: string; position: number }[];
  app_translations: { locale: Locale; name: string; tagline: string; description: string }[];
};

const COLUMNS = `
  id, slug, name, tagline, description, category, tags, icon_path, price_type, price_text,
  payment_url, app_languages, source_url, content_lang, is_pwa, created_at, updated_at,
  profiles ( id, display_name, avatar_url ),
  app_screenshots ( path, position ),
  app_translations ( locale, name, tagline, description )
`;

/**
 * A published app for its page, with the `locale` translation applied when one exists.
 * Pass `client` to override the cookie-bound server client (tests).
 */
export async function getAppBySlug(
  slug: string,
  locale: Locale,
  client?: SupabaseClient,
): Promise<AppDetail | null> {
  const db = (client ?? (await createServerClient())) as SupabaseClient;
  const [{ data, error }, opens] = await Promise.all([
    db.from('apps').select(COLUMNS).eq('slug', slug).eq('status', 'published').maybeSingle(),
    db.rpc('app_opens_total', { p_slug: slug }),
  ]);
  if (error) throw error;
  if (!data) return null;
  if (opens.error) throw opens.error;

  const row = data as unknown as Row;
  const tr = row.app_translations.find((t) => t.locale === locale && t.locale !== row.content_lang);
  return {
    id: row.id,
    slug: row.slug,
    locale,
    name: tr?.name ?? row.name,
    tagline: tr?.tagline ?? row.tagline,
    description: tr?.description || row.description,
    contentLang: tr?.locale ?? row.content_lang,
    descriptionLang: tr?.description ? tr.locale : row.content_lang,
    originalLang: row.content_lang,
    iconUrl: mediaUrl(row.icon_path),
    screenshots: [...row.app_screenshots]
      .sort((a, b) => a.position - b.position)
      .map((s) => mediaUrl(s.path))
      .filter((u): u is string => u !== null),
    category: row.category,
    tags: row.tags,
    priceType: row.price_type,
    priceText: row.price_text,
    paymentUrl: row.payment_url,
    appLanguages: row.app_languages,
    sourceUrl: row.source_url,
    isPwa: row.is_pwa,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    usage: displayCount(Number(opens.data ?? 0)),
    ratingAvg: null,
    ratingCount: 0,
    builder: {
      id: row.profiles?.id ?? '',
      name: row.profiles?.display_name ?? '',
      avatarUrl: row.profiles?.avatar_url ?? null,
    },
  };
}

const SYMBOLS: Record<string, string> = { $: 'USD', '₪': 'ILS', '€': 'EUR', '£': 'GBP' };
const CODES: Record<string, string> = {
  USD: 'USD', ILS: 'ILS', NIS: 'ILS', EUR: 'EUR', GBP: 'GBP', 'ש"ח': 'ILS', 'ש״ח': 'ILS', 'שח': 'ILS',
};

/** Reads one amount and one currency out of free-form price text ("$4", "₪15 לחודש", "12.50 EUR"). */
export function parsePrice(text: string | null): { amount: string; currency: string } | null {
  if (!text) return null;
  const amounts = text.match(/\d+(?:[.,]\d{1,2})?/g);
  if (!amounts || amounts.length !== 1) return null;
  const symbol = [...text].find((ch) => SYMBOLS[ch]);
  const code = Object.keys(CODES).find((c) => new RegExp(`(^|[^A-Za-z])${c}($|[^A-Za-z])`, 'i').test(text));
  const currency = symbol ? SYMBOLS[symbol] : code ? CODES[code] : null;
  if (!currency) return null;
  return { amount: amounts[0].replace(',', '.'), currency };
}

/** schema.org SoftwareApplication for an app page. */
export function appJsonLd(app: AppDetail): object {
  const site = siteUrl();
  let offers: Record<string, string> | undefined;
  if (app.priceType === 'free' || app.priceType === 'freemium') {
    offers = { '@type': 'Offer', price: '0' };
  } else {
    const parsed = parsePrice(app.priceText);
    if (parsed) {
      offers = { '@type': 'Offer', price: parsed.amount, priceCurrency: parsed.currency };
      if (app.paymentUrl) offers.url = app.paymentUrl;
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    description: app.tagline,
    operatingSystem: 'Web',
    applicationCategory: 'WebApplication',
    url: `${site}/${app.locale}/apps/${app.slug}`,
    inLanguage: app.contentLang,
    ...(app.iconUrl ? { image: app.iconUrl } : {}),
    ...(app.screenshots.length ? { screenshot: app.screenshots } : {}),
    ...(offers ? { offers } : {}),
    author: { '@type': 'Person', name: app.builder.name, url: `${site}/${app.locale}/builders/${app.builder.id}` },
    datePublished: app.createdAt,
    dateModified: app.updatedAt,
  };
}
