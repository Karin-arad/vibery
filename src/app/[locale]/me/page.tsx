import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/lib/auth/session';
import { localizeCount } from '@/lib/catalog/format';
import { getMyApps, type MyApp } from '@/lib/listing/mine';
import { createServerClient } from '@/lib/supabase/server';
import { displayCount } from '@/lib/usage/display';
import { AppIcon } from '@/components/AppIcon';
import { EmptyPanel } from '@/components/EmptyPanel';
import { Icon } from '@/components/Icon';
import { MyAppActions } from '@/components/MyAppActions';
import { buttonPrimary, textLink } from '@/components/ui';
import type { Locale } from '@/i18n/routing';

export async function generateMetadata({ params }: PageProps<'/[locale]/me'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Me' });
  return { title: t('title'), robots: { index: false } };
}

function StatusBadge({ status, label }: { status: MyApp['status']; label: string }) {
  const tone = status === 'published' ? 'bg-plum-tint' : status === 'hidden' ? 'bg-macaron' : 'bg-sugar';
  return (
    <span className={`inline-flex whitespace-nowrap rounded-pill border border-latte px-2.5 py-0.5 text-label ${tone}`}>
      {label}
    </span>
  );
}

export default async function MePage({ params }: PageProps<'/[locale]/me'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser(locale as Locale, `/${locale}/me`);
  const db = await createServerClient();
  const [t, apps, profile] = await Promise.all([
    getTranslations({ locale, namespace: 'Me' }),
    getMyApps(),
    db.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
  ]);
  const name = profile.data?.display_name || user.email || '';
  const count = (n: number) => {
    const shown = displayCount(n);
    return shown ? localizeCount(shown, locale as Locale) : t('fewerThan10');
  };
  const opens30d = apps.reduce((sum, a) => sum + a.opens30d, 0);
  const published = apps.filter((a) => a.status === 'published').length;
  const statusLabel = (s: MyApp['status']) => t(`status_${s}`);
  const appName = (a: MyApp) => (
    <span dir="auto" lang={a.contentLang} className="text-[16px] font-semibold [overflow-wrap:anywhere]">
      {a.status === 'published' ? (
        <a href={`/${locale}/apps/${a.slug}`} className="text-chocolate hover:text-plum">{a.name}</a>
      ) : (
        a.name
      )}
    </span>
  );

  return (
    <main className="shell flex flex-col gap-8 pt-10 pb-20">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-headline">{t('title')}</h1>
          <p className="text-lead text-cocoa max-md:text-body">{t('greeting', { name })}</p>
        </div>
        <a href={`/${locale}/me/apps/new`} className={buttonPrimary}>
          <Icon name="plus" />
          {t('bakeNew')}
        </a>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
        <div className="flex flex-col gap-1 rounded-md border border-latte bg-sugar p-5">
          <span className="text-small text-cocoa">{t('opens30d')}</span>
          <span data-testid="opens-30d" className="font-heading text-headline tabular-nums">{count(opens30d)}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-md border border-latte bg-sugar p-5">
          <span className="text-small text-cocoa">{t('publishedCount')}</span>
          <span className="font-heading text-headline tabular-nums">{published}</span>
        </div>
        <div className="col-span-2 flex flex-col items-start gap-2 rounded-md border border-latte bg-sugar p-5 sm:col-span-1">
          <span className="text-small text-cocoa">{t('profileCard')}</span>
          <span dir="auto" className="font-heading text-title [overflow-wrap:anywhere]">{name}</span>
          <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1">
            <a href={`/${locale}/me/profile`} className={textLink}>{t('editProfile')}</a>
            <a href={`/${locale}/builders/${user.id}`} className={textLink}>{t('viewProfile')}</a>
          </div>
        </div>
      </div>

      {apps.length === 0 ? (
        <EmptyPanel
          title={t('emptyTitle')}
          body={t('emptyBody')}
          action={<a href={`/${locale}/me/apps/new`} className={buttonPrimary}>{t('bakeNew')}</a>}
        />
      ) : (
        <section aria-labelledby="my-apps" className="rounded-lg border border-latte bg-sugar px-4 py-3">
          <h2 id="my-apps" className="px-3 py-3 font-heading text-title">{t('myApps')}</h2>

          {/* Desktop: a table. Phones: the same rows as stacked cards (no sideways scrolling). */}
          <table className="w-full border-collapse text-[15px] max-md:hidden">
            <thead>
              <tr className="text-label text-cocoa">
                <th scope="col" className="px-3 py-2.5 text-start">{t('colApp')}</th>
                <th scope="col" className="px-3 py-2.5 text-start">{t('colStatus')}</th>
                <th scope="col" className="px-3 py-2.5 text-start">{t('colUses')}</th>
                <th scope="col" className="px-3 py-2.5 text-start"><span className="sr-only">{t('colActions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id} data-app-row={a.slug} className="border-t border-latte align-middle">
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-3">
                      <AppIcon src={a.iconUrl} name={a.name} size={44} />
                      {appName(a)}
                    </div>
                  </td>
                  <td className="px-3 py-4"><StatusBadge status={a.status} label={statusLabel(a.status)} /></td>
                  <td className="px-3 py-4 tabular-nums">{a.status === 'published' || a.opensTotal ? count(a.opensTotal) : '—'}</td>
                  <td className="px-3 py-4"><MyAppActions id={a.id} name={a.name} status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="flex flex-col md:hidden">
            {apps.map((a) => (
              <li key={a.id} data-app-row={a.slug} className="flex flex-col gap-3 border-t border-latte px-3 py-4">
                <div className="flex items-center gap-3">
                  <AppIcon src={a.iconUrl} name={a.name} size={44} />
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    {appName(a)}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-cocoa">
                      <StatusBadge status={a.status} label={statusLabel(a.status)} />
                      <span>{t('colUses')}: <span className="tabular-nums">{a.status === 'published' || a.opensTotal ? count(a.opensTotal) : '—'}</span></span>
                    </div>
                  </div>
                </div>
                <MyAppActions id={a.id} name={a.name} status={a.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
