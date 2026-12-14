import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { createServerClient } from '@/lib/supabase/server';

export type Category = { slug: string; label: string };

/** Categories in display order, labelled for `locale`. Cached per request. */
export const getCategories = cache(async (locale: Locale): Promise<Category[]> => {
  const db = await createServerClient();
  const { data, error } = await db.from('categories').select('slug, label_en, label_he').order('sort');
  if (error) throw error;
  return data.map((c) => ({ slug: c.slug, label: locale === 'he' ? c.label_he : c.label_en }));
});

export function categoryLabel(categories: Category[], slug: string): string {
  return categories.find((c) => c.slug === slug)?.label ?? slug;
}
