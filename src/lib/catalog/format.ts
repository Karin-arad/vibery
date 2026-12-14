import type { Locale } from '@/i18n/routing';

/** "500+" reads as "+500" in Hebrew (the plus leads, as in the approved Hebrew mockups). */
export function localizeCount(count: string, locale: Locale): string {
  return locale === 'he' && count.endsWith('+') ? `+${count.slice(0, -1)}` : count;
}

/** Card/page price: Free, Freemium, or the builder's price text for paid apps. */
export function priceLabel(
  priceType: 'free' | 'paid' | 'freemium',
  priceText: string | null,
  t: (key: 'free' | 'paid' | 'freemium') => string,
): string {
  if (priceType === 'paid') return priceText?.trim() || t('paid');
  return t(priceType);
}

const FRESH_MS = 14 * 86_400_000;

/** New apps (under 14 days old) carry the Fresh badge. */
export function isFresh(createdAt: string, now = Date.now()): boolean {
  return now - Date.parse(createdAt) < FRESH_MS;
}

/** Where "Bake an app" leads: the submit form (sign-in first when signed out). */
export function bakeHref(locale: string): string {
  return `/${locale}/me/apps/new`;
}
