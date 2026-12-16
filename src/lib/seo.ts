import type { Metadata } from 'next';
import { routing, type Locale } from '@/i18n/routing';

/** Canonical URL plus hreflang alternates for `path` (relative to the locale, e.g. "/apps"). */
export function localeAlternates(locale: Locale, path: string): Metadata['alternates'] {
  return {
    canonical: `/${locale}${path}`,
    languages: {
      ...Object.fromEntries(routing.locales.map((l) => [l, `/${l}${path}`])),
      'x-default': `/${routing.defaultLocale}${path}`,
    },
  };
}
