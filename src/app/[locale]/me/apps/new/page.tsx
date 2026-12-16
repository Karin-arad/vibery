import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import { getCategories } from '@/lib/catalog/categories';
import { createServerClient } from '@/lib/supabase/server';
import { ListingForm } from '@/components/ListingForm';
import type { Locale } from '@/i18n/routing';
import { localeAlternates } from '@/lib/seo';

export async function generateMetadata({ params }: PageProps<'/[locale]/me/apps/new'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Listing' });
  return {
    title: t('newMetaTitle'),
    description: t('newMetaDescription'),
    alternates: localeAlternates(locale as Locale, '/me/apps/new'),
    openGraph: { description: t('newMetaDescription') },
    robots: { index: false },
  };
}

export default async function NewAppPage({ params }: PageProps<'/[locale]/me/apps/new'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me/apps/new`);
  const [t, categories, profile] = await Promise.all([
    getTranslations({ locale, namespace: 'Listing' }),
    getCategories(locale as Locale),
    (await createServerClient()).from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
  ]);

  return (
    <main className="shell flex flex-col gap-7 pt-10 pb-20">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-headline">{t('newTitle')}</h1>
        <p className="text-lead text-cocoa max-md:text-body">{t('newLead')}</p>
      </header>
      <ListingForm
        mode="create"
        userId={user.id}
        builderName={profile.data?.display_name ?? ''}
        categories={categories}
      />
    </main>
  );
}
