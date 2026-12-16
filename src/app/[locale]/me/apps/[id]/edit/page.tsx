import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import { getCategories } from '@/lib/catalog/categories';
import { createServerClient } from '@/lib/supabase/server';
import { FormAlert } from '@/components/form';
import { ListingForm } from '@/components/ListingForm';
import type { Locale } from '@/i18n/routing';
import { UUID_RE } from '@/lib/listing/schema';

export const metadata: Metadata = { robots: { index: false } };

export default async function EditAppPage({ params, searchParams }: PageProps<'/[locale]/me/apps/[id]/edit'>) {
  const { locale, id } = await params;
  // Set by the form when a new listing was published but its translation failed to save.
  const translationFailed = (await searchParams).notice === 'translationFailed';
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me/apps/${id}/edit`);
  if (!UUID_RE.test(id)) notFound();

  const db = await createServerClient();
  const { data: app, error } = await db
    .from('apps')
    .select(`
      id, slug, name, tagline, description, category, tags, icon_path, app_url, price_type, price_text,
      payment_url, app_languages, source_url, content_lang, status,
      app_screenshots ( path, position ),
      app_translations ( locale, name, tagline, description )
    `)
    .eq('id', id)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (!app) notFound();

  const [t, categories, profile] = await Promise.all([
    getTranslations({ locale, namespace: 'Listing' }),
    getCategories(locale as Locale),
    db.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
  ]);
  const contentLang = app.content_lang as Locale;
  const tr = app.app_translations.find((x) => x.locale !== contentLang) ?? null;

  return (
    <main className="shell flex flex-col gap-7 pt-10 pb-20">
      <header className="flex flex-col gap-2">
        <h1 dir="auto" className="font-heading text-headline [overflow-wrap:anywhere]">{t('editTitle', { name: app.name })}</h1>
        <p className="text-lead text-cocoa max-md:text-body">{t('editLead')}</p>
      </header>
      {translationFailed && <FormAlert>{t('translationFailed')}</FormAlert>}
      <ListingForm
        mode="edit"
        appId={app.id}
        status={app.status as 'published' | 'unpublished' | 'hidden'}
        userId={user.id}
        builderName={profile.data?.display_name ?? ''}
        categories={categories}
        initial={{
          name: app.name,
          tagline: app.tagline,
          description: app.description,
          category: app.category,
          tags: app.tags.join(', '),
          icon: app.icon_path ? [app.icon_path] : [],
          screenshots: [...app.app_screenshots].sort((a, b) => a.position - b.position).map((s) => s.path),
          app_url: app.app_url,
          price_type: app.price_type as 'free' | 'paid' | 'freemium',
          price_text: app.price_text ?? '',
          payment_url: app.payment_url ?? '',
          app_languages: app.app_languages,
          source_url: app.source_url ?? '',
          content_lang: contentLang,
        }}
        initialTranslation={tr && { name: tr.name, tagline: tr.tagline, description: tr.description }}
      />
    </main>
  );
}
