'use client';

import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { Icon } from './Icon';

/** Links to the same page in the other language. */
export function LocaleSwitch({ label, ariaLabel }: { label: string; ariaLabel: string }) {
  const pathname = usePathname();
  const other = useLocale() === 'he' ? 'en' : 'he';
  return (
    <Link
      href={pathname}
      locale={other}
      hrefLang={other}
      lang={other}
      aria-label={ariaLabel}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill px-2 text-[15px] font-semibold text-chocolate no-underline hover:bg-plum-tint hover:text-chocolate"
    >
      <Icon name="globe" size={17} className="max-md:hidden" />
      {label}
    </Link>
  );
}
