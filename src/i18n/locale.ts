import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { routing, type Locale } from './routing';

/**
 * The page's locale param, or a 404. Pages render in parallel with the layout, so each page
 * checks too (e.g. /favicon.ico reaches [locale] as "favicon.ico").
 */
export function pageLocale(raw: string): Locale {
  if (!hasLocale(routing.locales, raw)) notFound();
  return raw;
}
