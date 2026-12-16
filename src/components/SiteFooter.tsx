import { getLocale, getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { getCategories } from '@/lib/catalog/categories';
import { bakeHref } from '@/lib/catalog/format';

const link = 'link-grow inline-flex min-h-6 items-center text-sugar no-underline hover:text-sugar';

export async function SiteFooter() {
  const locale = (await getLocale()) as Locale;
  const [t, tBrand, tNav, categories] = await Promise.all([
    getTranslations('Footer'),
    getTranslations('Brand'),
    getTranslations('Nav'),
    getCategories(locale),
  ]);
  return (
    <footer className="bg-chocolate py-12 text-sugar">
      <div className="shell flex flex-wrap justify-between gap-10">
        <div className="flex flex-col gap-2">
          <p lang="en" className="font-display text-[32px] font-extrabold leading-none tracking-[-0.02em]">
            Vibery
          </p>
          <p className="text-[15px]">
            {tBrand.rich('taglineRich', { app: (chunks) => <span className="font-bold text-lemon">{chunks}</span> })}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-14 gap-y-8 text-[15px]">
          <nav aria-label={t('categories')}>
            <ul className="grid grid-cols-2 gap-x-10 gap-y-1.5">
              {categories.map((c) => (
                <li key={c.slug}>
                  <a className={link} href={`/${locale}/apps?category=${c.slug}`}>
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t('store')}>
            <ul className="flex flex-col gap-1.5">
              <li><a className={link} href={`/${locale}/apps`}>{t('allApps')}</a></li>
              <li><a className={link} href={`/${locale}/apps?sort=new`}>{t('newApps')}</a></li>
              <li><a className={link} href={`/${locale}/apps?sort=popular`}>{t('popularApps')}</a></li>
              <li><a className={link} href={bakeHref(locale)}>{tNav('bake')}</a></li>
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
