'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { Icon } from './Icon';

type Props = { label: string; ariaLabel: string };

function SwitchLink({ label, ariaLabel, query }: Props & { query: string }) {
  const pathname = usePathname();
  const other = useLocale() === 'he' ? 'en' : 'he';
  return (
    <Link
      href={query ? `${pathname}?${query}` : pathname}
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

function WithQuery(props: Props) {
  return <SwitchLink {...props} query={useSearchParams().toString()} />;
}

/** Links to the same page, with the same query (filters, next=...), in the other language. */
export function LocaleSwitch(props: Props) {
  // useSearchParams needs a Suspense boundary on statically rendered pages.
  return (
    <Suspense fallback={<SwitchLink {...props} query="" />}>
      <WithQuery {...props} />
    </Suspense>
  );
}
