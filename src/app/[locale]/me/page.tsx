import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';

export default async function MePage({ params }: PageProps<'/[locale]/me'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me`);
  const t = await getTranslations({ locale, namespace: 'Me' });
  return (
    <main className="shell flex flex-col gap-4 pt-10 pb-20">
      <h1 className="font-heading text-headline">{t('title')}</h1>
      <p className="text-cocoa">{t('signedInAs', { email: user.email ?? '' })}</p>
      <p className="w-fit rounded-md bg-macaron px-5 py-4">{t('soon')}</p>
    </main>
  );
}
