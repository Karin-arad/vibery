import { headers } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { getUser, signInPath } from '@/lib/auth/session';
import { bakeHref } from '@/lib/catalog/format';
import { createServerClient } from '@/lib/supabase/server';
import type { Locale } from '@/i18n/routing';
import { AccountMenu } from './AccountMenu';
import { HeaderSearch } from './HeaderSearch';
import { Icon } from './Icon';
import { LocaleSwitch } from './LocaleSwitch';
import { buttonPrimary } from './ui';

const navItem =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill px-2 text-[15px] text-chocolate no-underline hover:bg-plum-tint hover:text-chocolate';

async function signedInProfile() {
  const user = await getUser();
  if (!user) return null;
  const db = await createServerClient();
  const { data } = await db.from('profiles').select('display_name, avatar_url').eq('id', user.id).maybeSingle();
  return { name: data?.display_name ?? '', avatarUrl: data?.avatar_url ?? null };
}

export async function SiteHeader() {
  const locale = (await getLocale()) as Locale;
  const [t, profile, requestHeaders] = await Promise.all([getTranslations('Nav'), signedInProfile(), headers()]);
  // Set by src/proxy.ts from the request URL.
  const query = requestHeaders.get('x-vibery-search') ?? '';
  return (
    <header className="site-header sticky top-0 z-30 border-b border-latte bg-sugar">
      <div className="shell flex min-h-[68px] items-center gap-3 py-3 md:gap-8">
        <a
          href={`/${locale}`}
          aria-label={t('home')}
          lang="en"
          dir="ltr"
          className="wordmark whitespace-nowrap font-display text-[24px] font-extrabold tracking-[-0.02em] text-chocolate no-underline hover:text-chocolate md:text-[26px]"
        >
          Viber<span className="wordmark__y">y</span>
        </a>
        <HeaderSearch
          action={`/${locale}/apps`}
          label={t('search')}
          placeholder={t('search')}
          className="max-w-[520px] flex-1 max-md:hidden"
        />
        <nav aria-label={t('main')} className="ms-auto flex items-center gap-0.5 md:gap-4">
          <a href={`/${locale}/apps`} className={navItem}>
            <Icon name="search" className="md:hidden" />
            <span className="max-md:sr-only">{t('browse')}</span>
          </a>
          <LocaleSwitch initialQuery={query} label={t('switchLocale')} ariaLabel={t('switchLocaleLabel')} />
          {profile ? (
            <AccountMenu
              locale={locale}
              name={profile.name}
              avatarUrl={profile.avatarUrl}
              labels={{ account: t('account'), myApps: t('myApps'), signOut: t('signOut') }}
            />
          ) : (
            <a href={signInPath(locale, `/${locale}/me`)} className={navItem}>
              <Icon name="user" className="md:hidden" />
              <span className="max-md:sr-only">{t('signIn')}</span>
            </a>
          )}
          <a href={bakeHref(locale)} className={`${buttonPrimary} whitespace-nowrap max-md:ms-1 max-md:px-3.5 max-md:text-[14px]`}>
            {t('bake')}
          </a>
        </nav>
      </div>
    </header>
  );
}
