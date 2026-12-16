import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { pageLocale } from '@/i18n/locale';
import { getCategories } from '@/lib/catalog/categories';
import { searchApps } from '@/lib/catalog/search';
import { localeAlternates } from '@/lib/seo';
import { createServerClient } from '@/lib/supabase/server';
import { EmptyPanel } from '@/components/EmptyPanel';
import { Icon } from '@/components/Icon';
import { Shelf } from '@/components/Shelf';
import { chipIdle, sectionTitle } from '@/components/ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProfileLink = { label: string; url: string };

/** Profile links are stored as jsonb; keep only well-formed https links. */
function profileLinks(raw: unknown): ProfileLink[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): ProfileLink[] => {
    const url = typeof item === 'string' ? item : typeof item?.url === 'string' ? item.url : null;
    if (!url) return [];
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return [];
      const label = typeof item?.label === 'string' && item.label.trim() ? item.label.trim() : parsed.hostname;
      return [{ label, url: parsed.toString() }];
    } catch {
      return [];
    }
  });
}

const loadProfile = cache(async (id: string) => {
  if (!UUID.test(id)) return null;
  const db = await createServerClient();
  const { data, error } = await db.from('profiles').select('id, display_name, avatar_url, bio, links').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
});

export async function generateMetadata({ params }: PageProps<'/[locale]/builders/[id]'>): Promise<Metadata> {
  const { locale, id } = await params;
  const profile = await loadProfile(id);
  if (!profile) return {};
  const t = await getTranslations({ locale, namespace: 'Builder' });
  return {
    title: profile.display_name,
    description: profile.bio || t('metaDescription', { name: profile.display_name }),
    alternates: localeAlternates(locale as Locale, `/builders/${id}`),
  };
}

export default async function BuilderPage({ params }: PageProps<'/[locale]/builders/[id]'>) {
  const { locale: raw, id } = await params;
  const locale = pageLocale(raw);
  setRequestLocale(locale);
  const profile = await loadProfile(id);
  if (!profile) notFound();

  const [t, categories, apps] = await Promise.all([
    getTranslations('Builder'),
    getCategories(locale),
    searchApps({ owner: profile.id, sort: 'popular', locale }),
  ]);
  const links = profileLinks(profile.links);
  const name = profile.display_name;

  return (
    <main className="shell flex flex-col gap-12 pt-10 pb-20">
      <header className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
        {profile.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- avatar from the sign-in provider
          <img
            src={profile.avatar_url}
            alt=""
            width={96}
            height={96}
            referrerPolicy="no-referrer"
            className="size-24 flex-none rounded-full border border-latte bg-sugar object-cover"
          />
        ) : (
          <span aria-hidden="true" className="flex size-24 flex-none items-center justify-center rounded-full bg-plum-tint font-heading text-[40px] font-extrabold">
            {[...name.trim()][0]?.toUpperCase()}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <h1 dir="auto" className="font-heading text-headline [overflow-wrap:anywhere]">{name}</h1>
          {profile.bio && (
            <p dir="auto" className="max-w-[68ch] whitespace-pre-line text-cocoa">
              {profile.bio}
            </p>
          )}
          {links.length > 0 && (
            <ul aria-label={t('links')} className="flex flex-wrap gap-2">
              {links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer me ugc nofollow" className={chipIdle}>
                    <Icon name="link" size={15} />
                    <span dir="auto">{l.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      <section aria-labelledby="apps" className="flex flex-col gap-5">
        <h2 id="apps" dir="auto" className={sectionTitle}>
          {t('apps', { name })}
        </h2>
        {apps.items.length > 0 ? (
          <Shelf apps={apps.items} categories={categories} />
        ) : (
          <EmptyPanel title={t('noApps')} body="" />
        )}
      </section>
    </main>
  );
}
