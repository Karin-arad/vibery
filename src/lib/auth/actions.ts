'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { createServerClient } from '@/lib/supabase/server';

/** Signs the user out (clears the auth cookies) and returns to the locale's home page. */
export async function signOut(formData: FormData): Promise<void> {
  const raw = formData.get('locale');
  const locale = typeof raw === 'string' && hasLocale(routing.locales, raw) ? raw : routing.defaultLocale;
  const supabase = await createServerClient();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) console.error('sign-out failed', error.message);
  // The header is in the layout: re-render it signed out.
  revalidatePath('/', 'layout');
  redirect(`/${locale}`);
}
