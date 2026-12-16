import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, type ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { pageLocale } from '@/i18n/locale';
import { appJsonLd, getAppBySlug } from '@/lib/catalog/app';
import { categoryLabel, getCategories } from '@/lib/catalog/categories';
import { isFresh, localizeCount, priceLabel } from '@/lib/catalog/format';
import { searchApps } from '@/lib/catalog/search';
import { localeAlternates } from '@/lib/seo';
import { AppIcon } from '@/components/AppIcon';
import { Icon } from '@/components/Icon';
import { InstallHelp } from '@/components/InstallHelp';
import { OpenButton } from '@/components/OpenButton';
import { Shelf } from '@/components/Shelf';
import { buttonSecondary, growLink, sectionTitle } from '@/components/ui';

const loadApp = cache((slug: string, locale: Locale) => getAppBySlug(slug, locale));

export async function generateMetadata({ params }: PageProps<'/[locale]/apps/[slug]'>): Promise<Metadata> {
  const { locale, slug } = await params;
  const app = await loadApp(slug, locale as Locale);
  if (!app) return {};
  return {
    title: app.name,
    description: app.tagline,
    alternates: localeAlternates(locale as Locale, `/apps/${slug}`),
    openGraph: { title: app.name, description: app.tagline, type: 'website', url: `/${locale}/apps/${slug}` },
    twitter: { card: 'summary_large_image', title: app.name, description: app.tagline },
  };
}

function Stat({ value, label, testId }: { value: ReactNode; label: string; testId?: string }) {
  return (
    <div className="min-w-0">
      <p data-testid={testId} dir="auto" className="text-[20px] font-bold leading-tight [overflow-wrap:anywhere]">
        {value}
      </p>
      <p className="text-label font-normal text-cocoa">{label}</p>
    </div>
  );
}

export default async function AppPage({ params }: PageProps<'/[locale]/apps/[slug]'>) {
  const { locale: raw, slug } = await params;
  const locale = pageLocale(raw);
  setRequestLocale(locale);
  const app = await loadApp(slug, locale);
  if (!app) notFound();

  const [t, tCard, tPrice, tBrowse, categories, more] = await Promise.all([
    getTranslations('App'),
    getTranslations('Card'),
    getTranslations('Price'),
    getTranslations('Browse'),
    getCategories(locale),
    searchApps({ owner: app.builder.id, sort: 'popular', locale }),
  ]);
  const category = categoryLabel(categories, app.category);
  const price = priceLabel(app.priceType, app.priceText, tPrice);
  const languages = new Intl.DisplayNames([locale], { type: 'language' });
  const appLanguages = new Intl.ListFormat(locale, { type: 'unit', style: 'narrow' }).format(
    app.appLanguages.map((code) => {
      try {
        return languages.of(code) ?? code;
      } catch {
        return code;
      }
    }),
  );
  const baked = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(new Date(app.createdAt));
  const moreApps = more.items.filter((a) => a.slug !== app.slug).slice(0, 4);
  const jsonLd = JSON.stringify(appJsonLd(app)).replace(/</g, '\\u003c');
  // Only real listing data: the description is shown when it says more than the tagline above it.
  const norm = (s: string) => s.trim().replace(/[\s.!?…]+$/u, '').replace(/\s+/g, ' ');
  const description = app.description.trim() && norm(app.description) !== norm(app.tagline) ? app.description.trim() : '';
  const hasShots = app.screenshots.length > 0;
  const vt = (part: string) => ({ viewTransitionName: `${part}-${app.slug}` });

  return (
    <main className="shell flex flex-col gap-8 pt-8 pb-32 md:pb-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <nav aria-label={t('breadcrumb')} className="text-small text-cocoa">
        <ol className="flex flex-wrap items-center gap-2">
          <li><a href={`/${locale}/apps`} className={`${growLink} inline-flex min-h-6 items-center`}>{tBrowse('title')}</a></li>
          <li aria-hidden="true">/</li>
          <li><a href={`/${locale}/apps?category=${app.category}`} className={`${growLink} inline-flex min-h-6 items-center`}>{category}</a></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" dir="auto" lang={app.contentLang} className="min-w-0 truncate">{app.name}</li>
        </ol>
      </nav>

      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_340px] md:gap-x-12">
        <header className="flex items-center gap-4 md:col-start-1 md:row-start-1 md:gap-5">
          <AppIcon src={app.iconUrl} name={app.name} size={96} className="max-md:hidden" style={vt('app-icon')} />
          <AppIcon src={app.iconUrl} name={app.name} size={76} className="md:hidden" />
          <div className="flex min-w-0 flex-col items-start gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1
                dir="auto"
                lang={app.contentLang}
                style={vt('app-name')}
                className="font-heading text-[clamp(1.875rem,4.5vw,2.75rem)] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]"
              >
                {app.name}
              </h1>
              {isFresh(app.createdAt) && (
                <span className="rounded-pill bg-lemon px-2.5 py-0.5 text-label text-chocolate">{tCard('fresh')}</span>
              )}
            </div>
            <p dir="auto" lang={app.contentLang} className="text-[18px] leading-snug text-cocoa">
              {app.tagline}
            </p>
            <a href={`/${locale}/builders/${app.builder.id}`} className={`${growLink} text-[15px] font-semibold`}>
              {tCard('bakedBy', { name: app.builder.name })}
            </a>
          </div>
        </header>

        <aside className="flex flex-col gap-4 rounded-lg border border-latte bg-sugar p-5 md:sticky md:top-[92px] md:col-start-2 md:row-span-2 md:row-start-1 md:gap-[18px] md:p-6 md:shadow-lift">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p data-testid="price" dir="auto" className="font-heading text-[32px] font-extrabold leading-tight">
              {price}
            </p>
            <p className="text-small text-cocoa">{t('opensInBrowser')}</p>
          </div>
          {app.priceType === 'freemium' && (
            <p dir="auto" className="-mt-2 text-small text-cocoa">
              {app.priceText || t('freemiumNote')}
            </p>
          )}
          <OpenButton slug={app.slug} label={t('open', { name: app.name })} className="max-md:hidden" />
          {app.priceType === 'paid' && app.paymentUrl && (
            <div className="flex flex-col gap-2">
              <a href={app.paymentUrl} target="_blank" rel="noopener noreferrer ugc nofollow" className={`${buttonSecondary} w-full`}>
                <Icon name="external" />
                {t('pay')}
              </a>
              <p className="text-label font-normal text-cocoa">{t('payNote')}</p>
            </div>
          )}
          {app.isPwa && <InstallHelp />}
          <div className="grid grid-cols-2 gap-3 border-t border-latte pt-4">
            {app.usage && <Stat testId="usage" value={localizeCount(app.usage, locale)} label={t('usage')} />}
            {appLanguages && <Stat value={<span className="text-[15px] font-semibold">{appLanguages}</span>} label={t('languages')} />}
            <Stat value={<span className="text-[15px] font-semibold">{baked}</span>} label={t('baked')} />
            <Stat value={<span className="text-[15px] font-semibold">{category}</span>} label={tBrowse('category')} />
          </div>
          {app.sourceUrl && (
            <a href={app.sourceUrl} target="_blank" rel="noopener noreferrer ugc nofollow" className="inline-flex min-h-11 items-center gap-1.5 text-small">
              <Icon name="code" size={17} />
              {t('source')}
            </a>
          )}
          <a
            href={`/${locale}/builders/${app.builder.id}`}
            className="group flex min-h-11 items-center gap-3 rounded-md border border-latte p-3 text-chocolate no-underline transition-colors hover:bg-plum-tint hover:text-chocolate"
          >
            {app.builder.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- builder media
              <img src={app.builder.avatarUrl} alt="" width={40} height={40} className="size-10 flex-none rounded-pill border border-latte object-cover" />
            ) : (
              <AppIcon src={null} name={app.builder.name} size={40} className="rounded-pill!" />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="text-label font-normal text-cocoa">{t('baker')}</span>
              <span dir="auto" className="truncate text-[15px] font-semibold">{app.builder.name}</span>
            </span>
          </a>
        </aside>

        <div className="flex min-w-0 flex-col gap-8 md:col-start-1 md:row-start-2">
          {app.screenshots.length > 0 && (
            <section aria-label={t('screenshots')}>
              <ul className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-2 [scrollbar-width:thin] md:mx-0 md:px-0">
                {app.screenshots.map((src, i) => (
                  <li key={src} className="flex-none snap-start">
                    {/* eslint-disable-next-line @next/next/no-img-element -- builder media from Supabase storage */}
                    <img
                      src={src}
                      alt={t('screenshotAlt', { name: app.name, n: i + 1 })}
                      loading={i < 2 ? 'eager' : 'lazy'}
                      className="h-[360px] w-auto min-w-[160px] rounded-md border border-latte bg-sugar object-contain md:h-[440px]"
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!hasShots && (
            // No screenshots yet: the app's own icon, large, on a warm panel, so the page isn't empty.
            <div
              data-testid="icon-panel"
              className="flex items-center justify-center rounded-lg border border-latte bg-[radial-gradient(circle_at_50%_40%,var(--color-sugar),var(--color-macaron)_140%)] py-14 md:py-20"
            >
              <AppIcon src={app.iconUrl} name={app.name} size={176} className="shadow-lift" />
            </div>
          )}

          {(description || app.tags.length > 0) && (
            <section aria-labelledby="about" className="flex flex-col gap-3">
              <h2 id="about" className="font-heading text-[clamp(1.375rem,2.5vw,1.625rem)] font-bold">
                {t('about')}
              </h2>
              {description && (
                <p dir="auto" lang={app.descriptionLang} className="max-w-[68ch] whitespace-pre-line text-body">
                  {description}
                </p>
              )}
              {app.tags.length > 0 && (
                <ul aria-label={t('tags')} className="flex flex-wrap gap-2 pt-1">
                  {app.tags.map((tag) => (
                    <li key={tag} dir="auto" className="inline-flex min-h-9 items-center rounded-pill border border-latte bg-sugar px-3.5 text-small text-cocoa">
                      {tag}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {moreApps.length > 0 && (
        <section aria-labelledby="more" className="flex flex-col gap-5 pt-6">
          <h2 id="more" className={sectionTitle}>
            {t('moreFrom', { name: app.builder.name })}
          </h2>
          <Shelf apps={moreApps} categories={categories} morph />
        </section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-latte bg-sugar px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] md:hidden">
        <OpenButton slug={app.slug} label={t('open', { name: app.name })} />
      </div>
    </main>
  );
}
