import { setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';

export default async function MePage({ params }: PageProps<'/[locale]/me'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me`);
  return (
    <main className="p-8">
      <p>{user.email}</p>
    </main>
  );
}
