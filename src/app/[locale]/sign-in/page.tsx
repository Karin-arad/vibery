import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { localeAlternates } from '@/lib/seo';
import { SignInButton } from '@/components/SignInButton';
import { safeNext } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';

export async function generateMetadata({ params }: PageProps<'/[locale]/sign-in'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Auth' });
  return {
    title: t('title'),
    description: t('metaDescription'),
    alternates: localeAlternates(locale as Locale, '/sign-in'),
    openGraph: { description: t('metaDescription') },
    robots: { index: false },
  };
}

export default async function SignInPage({
  params,
  searchParams,
}: PageProps<'/[locale]/sign-in'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const raw = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const next = safeNext(raw ?? null, locale as Locale);
  const t = await getTranslations({ locale, namespace: 'Auth' });

  return (
    <main className="shell flex flex-1 items-start justify-center py-16">
      <div className="flex w-full max-w-[440px] flex-col items-start gap-5 rounded-lg border border-latte bg-sugar p-6 md:p-8">
        <h1 className="font-heading text-headline">{t('title')}</h1>
        <p className="text-cocoa">{t('subtitle')}</p>
        {sp.error === 'auth' && (
          <p role="alert" className="flex items-center gap-2 font-semibold text-raspberry">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            {t('error')}
          </p>
        )}
        <SignInButton label={t('google')} next={next} locale={locale} />
      </div>
    </main>
  );
}
