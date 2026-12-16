import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import { createServerClient } from '@/lib/supabase/server';
import { ProfileForm } from '@/components/ProfileForm';
import { textLink } from '@/components/ui';
import type { Locale } from '@/i18n/routing';

export async function generateMetadata({ params }: PageProps<'/[locale]/me/profile'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Profile' });
  return { title: t('title'), robots: { index: false } };
}

/** Stored links are strings or {label, url} objects; the form edits the URLs. */
function linkUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((l) => (typeof l === 'string' ? [l] : typeof l?.url === 'string' ? [l.url] : []));
}

export default async function ProfilePage({ params }: PageProps<'/[locale]/me/profile'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me/profile`);
  const db = await createServerClient();
  const [t, { data: profile }] = await Promise.all([
    getTranslations({ locale, namespace: 'Profile' }),
    db.from('profiles').select('display_name, bio, links').eq('id', user.id).maybeSingle(),
  ]);

  return (
    <main className="shell pt-10 pb-20">
      <div className="flex max-w-[720px] flex-col gap-7">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-headline">{t('title')}</h1>
        <p className="text-cocoa">{t('lead')}</p>
        <div className="flex flex-wrap gap-x-4">
          <a href={`/${locale}/me`} className={textLink}>{t('back')}</a>
          <a href={`/${locale}/builders/${user.id}`} className={textLink}>{t('view')}</a>
        </div>
      </header>
      <ProfileForm
        initial={{
          display_name: profile?.display_name ?? '',
          bio: profile?.bio ?? '',
          links: linkUrls(profile?.links),
        }}
      />
      </div>
    </main>
  );
}
