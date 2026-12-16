'use client';

import { useEffect, useRef } from 'react';
import { signOut } from '@/lib/auth/actions';
import { Icon } from './Icon';

type Props = {
  locale: string;
  name: string;
  avatarUrl: string | null;
  labels: { account: string; myApps: string; signOut: string };
};

const item =
  'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 text-start text-[15px] font-semibold text-chocolate no-underline hover:bg-plum-tint hover:text-chocolate';

/** The signed-in avatar menu (DESIGN.md Navigation): My apps and Sign out. */
export function AccountMenu({ locale, name, avatarUrl, labels }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);

  // A plain <details> works without JS; with JS it also closes on Escape and outside clicks.
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) {
        el.open = false;
        if (e instanceof KeyboardEvent) el.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  const initial = [...name.trim()][0]?.toUpperCase() ?? '';
  return (
    <details ref={ref} className="relative">
      <summary
        aria-label={labels.account}
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-pill hover:bg-plum-tint [&::-webkit-details-marker]:hidden"
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- avatar from the sign-in provider
          <img src={avatarUrl} alt="" width={32} height={32} referrerPolicy="no-referrer" className="size-8 rounded-full border border-latte bg-sugar object-cover" />
        ) : initial ? (
          <span aria-hidden="true" dir="auto" className="flex size-8 items-center justify-center rounded-full bg-plum-tint font-heading text-[15px] font-extrabold">
            {initial}
          </span>
        ) : (
          <Icon name="user" />
        )}
      </summary>
      <div className="absolute end-0 top-full z-40 mt-2 flex w-max min-w-48 flex-col gap-0.5 rounded-md border border-latte bg-sugar p-1.5 shadow-pop">
        <a href={`/${locale}/me`} className={item}>
          <Icon name="grid" />
          {labels.myApps}
        </a>
        <form action={signOut}>
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className={`${item} cursor-pointer`}>
            <Icon name="logout" className="rtl:-scale-x-100" />
            {labels.signOut}
          </button>
        </form>
      </div>
    </details>
  );
}
