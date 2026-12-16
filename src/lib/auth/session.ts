import 'server-only';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import type { Locale } from '@/i18n/routing';

const BASE = 'http://vibery.invalid';

/** Returns `next` only if it is a same-origin path; otherwise the locale root. */
export function safeNext(next: string | null, locale: Locale): string {
  const fallback = `/${locale}`;
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  // Backslashes and control characters are normalised by browsers into other characters.
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    if (new URL(next, BASE).origin !== BASE) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

export function signInPath(locale: Locale, next: string): string {
  return `/${locale}/sign-in?next=${encodeURIComponent(safeNext(next, locale))}`;
}

export async function getUser(): Promise<User | null> {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function requireUser(locale: Locale, next: string): Promise<User> {
  const user = await getUser();
  if (!user) redirect(signInPath(locale, next));
  return user;
}
