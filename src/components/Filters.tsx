import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Category } from '@/lib/catalog/categories';
import { Icon } from './Icon';
import { chipIdle, chipSelected } from './ui';

export type BrowseQuery = {
  q?: string;
  category?: string;
  price?: 'free' | 'paid' | 'freemium';
  lang?: 'en' | 'he';
  sort?: 'popular' | 'new';
  page?: number;
};

const ORDER = ['q', 'category', 'price', 'lang', 'sort', 'page'] as const;

/** Browse URL for `query` with `changes` applied; any filter change goes back to page 1. */
export function browseHref(locale: string, query: BrowseQuery, changes: Partial<BrowseQuery>): string {
  const next: BrowseQuery = { ...query, page: undefined, ...changes };
  const params = new URLSearchParams();
  for (const key of ORDER) {
    const value = next[key];
    if (value !== undefined && value !== '' && !(key === 'page' && value === 1)) params.set(key, String(value));
  }
  const qs = params.toString();
  return `/${locale}/apps${qs ? `?${qs}` : ''}`;
}

function Chip({ href, selected, children }: { href: string; selected: boolean; children: ReactNode }) {
  return (
    <a href={href} aria-current={selected ? 'true' : undefined} className={selected ? chipSelected : chipIdle}>
      {selected && <Icon name="check" size={14} />}
      {children}
    </a>
  );
}

/** Filter chips as plain links, so every filter lives in the URL and works without JS. */
export function Filters({ locale, query, categories }: { locale: string; query: BrowseQuery; categories: Category[] }) {
  const t = useTranslations('Browse');
  const tPrice = useTranslations('Price');
  const href = (changes: Partial<BrowseQuery>) => browseHref(locale, query, changes);
  const toggle = <K extends 'price' | 'lang'>(key: K, value: BrowseQuery[K]) =>
    href({ [key]: query[key] === value ? undefined : value } as Partial<BrowseQuery>);

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label={t('category')}
        className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        <Chip href={href({ category: undefined })} selected={!query.category}>
          {t('all')}
        </Chip>
        {categories.map((c) => (
          <Chip key={c.slug} href={href({ category: c.slug })} selected={query.category === c.slug}>
            {c.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <div role="group" aria-label={t('price')} className="flex flex-wrap gap-2">
          {(['free', 'freemium', 'paid'] as const).map((p) => (
            <Chip key={p} href={toggle('price', p)} selected={query.price === p}>
              {tPrice(p)}
            </Chip>
          ))}
        </div>
        <div role="group" aria-label={t('language')} className="flex flex-wrap gap-2">
          <Chip href={toggle('lang', 'en')} selected={query.lang === 'en'}>
            {t('langEn')}
          </Chip>
          <Chip href={toggle('lang', 'he')} selected={query.lang === 'he'}>
            {t('langHe')}
          </Chip>
        </div>
      </div>
    </div>
  );
}

/** Popular / New switch shown next to the result count. */
export function SortSwitch({ locale, query, active }: { locale: string; query: BrowseQuery; active?: 'popular' | 'new' }) {
  const t = useTranslations('Browse');
  return (
    <div role="group" aria-label={t('sort')} className="flex items-center gap-1">
      <span className="text-cocoa">{t('sort')}:</span>
      {(['popular', 'new'] as const).map((s) => (
        <a
          key={s}
          href={browseHref(locale, query, { sort: s })}
          aria-current={active === s ? 'true' : undefined}
          className={`inline-flex min-h-11 items-center rounded-pill px-2.5 ${
            active === s
              ? 'font-semibold text-chocolate underline decoration-lemon-deep decoration-2 underline-offset-4 transition-colors hover:bg-plum-tint hover:text-chocolate'
              : 'text-plum no-underline transition-colors hover:bg-plum-tint hover:text-plum-deep'
          }`}
        >
          {t(s)}
        </a>
      ))}
    </div>
  );
}
