import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SignInButton } from '@/components/SignInButton';
import { safeNext } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';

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
    <main className="mx-auto flex max-w-md flex-col items-start gap-4 p-8">
      <h1 className="text-4xl font-extrabold">{t('title')}</h1>
      <p>{t('subtitle')}</p>
      {sp.error === 'auth' && (
        <p role="alert" className="font-semibold text-red-700">
          {t('error')}
        </p>
      )}
      <SignInButton label={t('google')} next={next} locale={locale} />
    </main>
  );
}
