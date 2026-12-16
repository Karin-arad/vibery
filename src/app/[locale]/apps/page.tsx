import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { pageLocale } from '@/i18n/locale';
import { categoryLabel, getCategories } from '@/lib/catalog/categories';
import { bakeHref } from '@/lib/catalog/format';
import { PAGE_SIZE, searchApps } from '@/lib/catalog/search';
import { localeAlternates } from '@/lib/seo';
import { CtaBand } from '@/components/CtaBand';
import { EmptyPanel } from '@/components/EmptyPanel';
import { browseHref, Filters, SortSwitch, type BrowseQuery } from '@/components/Filters';
import { Icon } from '@/components/Icon';
import { SearchField } from '@/components/SearchField';
import { Shelf } from '@/components/Shelf';
import { buttonSecondary } from '@/components/ui';

const PRICES = ['free', 'paid', 'freemium'] as const;
const LANGS = ['en', 'he'] as const;
const SORTS = ['popular', 'new'] as const;

function one(v: string | string[] | undefined): string | undefined {
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
}

function pick<T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(v as T) ? (v as T) : undefined;
}

export async function generateMetadata({ params }: PageProps<'/[locale]/apps'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Browse' });
  return { title: t('title'), description: t('metaDescription'), alternates: localeAlternates(locale as Locale, '/apps') };
}

export default async function BrowsePage({ params, searchParams }: PageProps<'/[locale]/apps'>) {
  const { locale: raw } = await params;
  const locale = pageLocale(raw);
  setRequestLocale(locale);
  const sp = await searchParams;
  const [t, tNav, categories] = await Promise.all([
    getTranslations('Browse'),
    getTranslations('Nav'),
    getCategories(locale),
  ]);

  const category = one(sp.category);
  const pageNum = Number.parseInt(one(sp.page) ?? '1', 10);
  const query: BrowseQuery = {
    q: one(sp.q)?.slice(0, 100),
    category: categories.some((c) => c.slug === category) ? category : undefined,
    price: pick(one(sp.price), PRICES),
    lang: pick(one(sp.lang), LANGS),
    sort: pick(one(sp.sort), SORTS),
    page: Number.isFinite(pageNum) && pageNum > 1 && pageNum <= 1000 ? pageNum : 1,
  };
  // Without a query, browse defaults to popular; with one, to relevance.
  const sort = query.sort ?? (query.q ? undefined : 'popular');
  const { items, total } = await searchApps({ ...query, sort, locale });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(query.q || query.category || query.price || query.lang);

  return (
    <main className="shell flex flex-col gap-5 pt-8 pb-20">
      <h1 className="font-heading text-headline">{t('title')}</h1>
      <SearchField
        action={`/${locale}/apps`}
        label={tNav('search')}
        placeholder={tNav('search')}
        defaultValue={query.q}
        keep={{ category: query.category, price: query.price, lang: query.lang, sort: query.sort }}
        className="max-w-[640px]"
      />
      <Filters locale={locale} query={query} categories={categories} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-small">
        {/* An h2 between the page title and the cards' h3 titles, so the outline doesn't skip a level. */}
        <h2 className="text-small font-normal text-cocoa" aria-live="polite">
          {query.category
            ? t('countIn', { count: total, category: categoryLabel(categories, query.category) })
            : t('count', { count: total })}
        </h2>
        <SortSwitch locale={locale} query={query} active={sort} />
      </div>

      {items.length > 0 ? (
        <Shelf apps={items} categories={categories} morph />
      ) : (
        <EmptyPanel
          title={t('emptyTitle')}
          body={t('moreBody')}
          action={
            filtered ? (
              <a href={`/${locale}/apps`} className={buttonSecondary}>{t('clear')}</a>
            ) : (
              <a href={bakeHref(locale)} className={buttonSecondary}>{tNav('bake')}</a>
            )
          }
        />
      )}

      {pages > 1 && (
        <nav aria-label={t('pagination')} className="flex items-center justify-between gap-4 text-small">
          {query.page! > 1 ? (
            <a href={browseHref(locale, query, { page: query.page! - 1 })} className={buttonSecondary}>
              <Icon name="arrowStart" className="rtl:-scale-x-100" />
              {t('previous')}
            </a>
          ) : <span />}
          <span className="text-cocoa">{t('page', { page: query.page!, pages })}</span>
          {query.page! < pages ? (
            <a href={browseHref(locale, query, { page: query.page! + 1 })} className={buttonSecondary}>
              {t('next')}
              <Icon name="arrowEnd" className="rtl:-scale-x-100" />
            </a>
          ) : <span />}
        </nav>
      )}

      {items.length > 0 && (
        <div className="mt-6">
          <CtaBand title={t('moreTitle')} body={t('moreBody')} href={bakeHref(locale)} label={tNav('bake')} />
        </div>
      )}
    </main>
  );
}
