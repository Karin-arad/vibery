import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getDirection, type Locale } from '@/i18n/routing';
import { pageLocale } from '@/i18n/locale';
import { categoryLabel, getCategories } from '@/lib/catalog/categories';
import { bakeHref, isFresh, localizeCount, priceLabel } from '@/lib/catalog/format';
import { searchApps } from '@/lib/catalog/search';
import { localeAlternates } from '@/lib/seo';
import { CtaBand } from '@/components/CtaBand';
import { EmptyPanel } from '@/components/EmptyPanel';
import { OvenHero } from '@/components/hero/OvenHero';
import { SearchField } from '@/components/SearchField';
import { Shelf } from '@/components/Shelf';
import { buttonSecondary, chipIdle, sectionTitle, textLink } from '@/components/ui';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Home' });
  return { description: t('lead'), alternates: localeAlternates(locale as Locale, '') };
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale: raw } = await params;
  const locale = pageLocale(raw);
  setRequestLocale(locale);
  const [t, tBrand, tNav, tCard, tPrice, categories, fresh, popular] = await Promise.all([
    getTranslations('Home'),
    getTranslations('Brand'),
    getTranslations('Nav'),
    getTranslations('Card'),
    getTranslations('Price'),
    getCategories(locale),
    searchApps({ sort: 'new', locale }),
    searchApps({ sort: 'popular', locale }),
  ]);

  const shelf = (id: string, title: string, more: { href: string; label: string }, items: typeof fresh.items, morph = false) => (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className={sectionTitle}>
          {title}
        </h2>
        {items.length > 0 && (
          <a href={more.href} className={textLink}>
            {more.label}
          </a>
        )}
      </div>
      {items.length > 0 ? (
        <Shelf apps={items.slice(0, 4)} categories={categories} trimToRows morph={morph} />
      ) : (
        <EmptyPanel
          title={t('emptyTitle')}
          body={t('emptyBody')}
          action={<a href={bakeHref(locale)} className={buttonSecondary}>{tNav('bake')}</a>}
        />
      )}
    </section>
  );

  // Real apps for the hero's tunnel cards (up to 12 distinct): fresh first, then popular, drawn as
  // the shelf's card with the same lines AppCard shows. There are no ratings yet, so none is shown.
  const heroApps = [...fresh.items, ...popular.items].map((a) => ({
    name: a.name,
    iconUrl: a.iconUrl,
    tagline: a.tagline,
    fresh: isFresh(a.createdAt),
    meta: [
      ...(a.usage ? [tCard('uses', { count: localizeCount(a.usage, locale) })] : []),
      ...(categoryLabel(categories, a.category) ? [categoryLabel(categories, a.category)] : []),
      priceLabel(a.priceType, a.priceText, tPrice),
    ],
    bakedBy: tCard('bakedBy', { name: a.builderName }),
    dir: a.contentLang === 'he' ? ('rtl' as const) : ('ltr' as const),
  }));

  return (
    <main className="flex flex-col pb-20">
      <OvenHero
        apps={heroApps}
        skipLabel={t('skipToShelf')}
        caption={t('tunnelCaption')}
        freshLabel={tCard('fresh')}
        dir={getDirection(locale)}
        shelfId="shelf"
      >
        <h1 className="text-display">{tBrand('name')}</h1>
        <p className="font-heading text-[clamp(1.25rem,2.4vw,1.875rem)] font-bold leading-[1.15] tracking-[-0.01em]">
          {tBrand.rich('taglineRich', {
            app: (chunks) => (
              <span className="rounded-[0.2em] bg-lemon px-[0.18em] [box-decoration-break:clone]">{chunks}</span>
            ),
          })}
        </p>
      </OvenHero>

      {/* The landing: the flight ends on the first shelf, which rises over the stage as the tunnel
          nears its exit (globals.css); then the intro, the categories and the rest follow. */}
      <div className="oven-hero-landing flex flex-col">
        <div id="shelf" tabIndex={-1} className="shell scroll-mt-[69px] pt-10 outline-none md:pt-12">
          {shelf('fresh', t('fresh'), { href: `/${locale}/apps?sort=new`, label: t('seeAllNew') }, fresh.items, true)}
        </div>

        <div className="shell flex flex-col items-center gap-5 pt-16 text-center">
          <p className="max-w-[44ch] text-lead text-cocoa">{t('lead')}</p>
          <p className="max-w-[44ch] text-lead text-cocoa">{t('leadSeekers')}</p>
          <SearchField
            action={`/${locale}/apps`}
            label={tNav('search')}
            placeholder={t('searchPlaceholder')}
            size="lg"
            className="mt-1 w-full max-w-[560px] text-start"
          />
        </div>

        <div className="shell flex flex-col gap-xxl pt-xxl">
          <section aria-labelledby="categories" className="flex flex-col gap-5">
            <h2 id="categories" className={sectionTitle}>
              {t('categories')}
            </h2>
            <ul className="flex flex-wrap gap-2.5">
              {categories.map((c) => (
                <li key={c.slug}>
                  <a href={`/${locale}/apps?category=${c.slug}`} className={chipIdle}>
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>

          {shelf('popular', t('popular'), { href: `/${locale}/apps?sort=popular`, label: t('seeAllPopular') }, popular.items)}

          <CtaBand title={t('ctaTitle')} body={t('ctaBody')} href={bakeHref(locale)} label={tNav('bake')} />
        </div>
      </div>
    </main>
  );
}
