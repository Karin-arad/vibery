'use client';

import type { ComponentProps } from 'react';
import { usePathname } from '@/i18n/navigation';
import { SearchField } from './SearchField';

/** The header search, left out on the browse page, which has its own (filter-aware) search. */
export function HeaderSearch(props: ComponentProps<typeof SearchField>) {
  if (usePathname() === '/apps') return <div className="flex-1 max-md:hidden" />;
  return <SearchField {...props} />;
}
