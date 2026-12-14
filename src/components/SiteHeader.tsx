import { useLocale, useTranslations } from 'next-intl';
import { bakeHref } from '@/lib/catalog/format';
import { HeaderSearch } from './HeaderSearch';
import { Icon } from './Icon';
import { LocaleSwitch } from './LocaleSwitch';
import { buttonPrimary } from './ui';

export function SiteHeader() {
  const locale = useLocale();
  const t = useTranslations('Nav');
  return (
    <header className="sticky top-0 z-30 border-b border-latte bg-sugar">
      <div className="shell flex min-h-[68px] items-center gap-3 py-3 md:gap-8">
        <a
          href={`/${locale}`}
          aria-label={t('home')}
          lang="en"
          className="font-display text-[24px] font-extrabold tracking-[-0.02em] text-chocolate no-underline hover:text-chocolate md:text-[26px]"
        >
          Vibery
        </a>
        <HeaderSearch
          action={`/${locale}/apps`}
          label={t('search')}
          placeholder={t('search')}
          className="max-w-[520px] flex-1 max-md:hidden"
        />
        <nav aria-label={t('main')} className="ms-auto flex items-center gap-1 md:gap-4">
          <a
            href={`/${locale}/apps`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill px-2 text-[15px] text-chocolate no-underline hover:bg-plum-tint hover:text-chocolate"
          >
            <Icon name="search" className="md:hidden" />
            <span className="max-md:sr-only">{t('browse')}</span>
          </a>
          <LocaleSwitch label={t('switchLocale')} ariaLabel={t('switchLocaleLabel')} />
          <a href={bakeHref(locale)} className={`${buttonPrimary} max-md:px-4`}>
            {t('bake')}
          </a>
        </nav>
      </div>
    </header>
  );
}
