import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { pageLocale } from '@/i18n/locale';
import { getCategories } from '@/lib/catalog/categories';
import { bakeHref } from '@/lib/catalog/format';
import { searchApps } from '@/lib/catalog/search';
import { localeAlternates } from '@/lib/seo';
import { EmptyPanel } from '@/components/EmptyPanel';
import { OvenArt } from '@/components/OvenArt';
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
  const [t, tBrand, tNav, categories, fresh, popular] = await Promise.all([
    getTranslations('Home'),
    getTranslations('Brand'),
    getTranslations('Nav'),
    getCategories(locale),
    searchApps({ sort: 'new', locale }),
    searchApps({ sort: 'popular', locale }),
  ]);

  const shelf = (id: string, title: string, more: { href: string; label: string }, items: typeof fresh.items) => (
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
        <Shelf apps={items.slice(0, 4)} categories={categories} trimToRows />
      ) : (
        <EmptyPanel
          title={t('emptyTitle')}
          body={t('emptyBody')}
          action={<a href={bakeHref(locale)} className={buttonSecondary}>{tNav('bake')}</a>}
        />
      )}
    </section>
  );

  return (
    <main className="shell flex flex-col gap-xxl pt-10 pb-20 md:pt-12">
      <section className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(300px,440px)] md:gap-12">
        <div className="flex flex-col gap-6">
          <h1 className="text-display">{tBrand('name')}</h1>
          <p className="font-heading text-[clamp(1.625rem,3.2vw,2.5rem)] font-bold leading-[1.1] tracking-[-0.01em]">
            {tBrand.rich('taglineRich', {
              app: (chunks) => (
                <span className="rounded-[0.2em] bg-lemon px-[0.18em] [box-decoration-break:clone]">{chunks}</span>
              ),
            })}
          </p>
          <p className="max-w-[38ch] text-lead text-cocoa">{t('lead')}</p>
          <p className="max-w-[38ch] text-lead text-cocoa">{t('leadSeekers')}</p>
          <SearchField
            action={`/${locale}/apps`}
            label={tNav('search')}
            placeholder={t('searchPlaceholder')}
            size="lg"
            className="max-w-[560px]"
          />
        </div>
        <OvenArt className="aspect-[440/460] w-full max-md:mx-auto max-md:aspect-[16/11] max-md:max-w-[420px]" />
      </section>

      {shelf('fresh', t('fresh'), { href: `/${locale}/apps?sort=new`, label: t('seeAllNew') }, fresh.items)}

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

      <section className="flex flex-col items-start justify-between gap-8 rounded-lg bg-chocolate p-8 text-sugar md:flex-row md:items-center md:p-12">
        <div className="flex max-w-[640px] flex-col gap-2.5">
          <h2 className="font-heading text-[clamp(2rem,4vw,2.75rem)] font-extrabold leading-none tracking-[-0.01em]">
            {t('ctaTitle')}
          </h2>
          <p className="text-[18px] leading-normal">{t('ctaBody')}</p>
        </div>
        <a
          href={bakeHref(locale)}
          className="inline-flex min-h-13 flex-none items-center whitespace-nowrap rounded-pill bg-lemon px-7 text-[17px] font-bold text-chocolate no-underline transition-colors hover:bg-lemon-deep hover:text-chocolate active:scale-[0.98]"
        >
          {tNav('bake')}
        </a>
      </section>
    </main>
  );
}
