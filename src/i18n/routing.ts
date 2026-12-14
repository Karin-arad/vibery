import { defineRouting } from 'next-intl/routing';

export type Locale = 'en' | 'he';

export const routing = defineRouting({
  locales: ['en', 'he'],
  defaultLocale: 'en',
});

export function getDirection(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'he' ? 'rtl' : 'ltr';
}
