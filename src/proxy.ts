import createMiddleware from 'next-intl/middleware';
import { createServerClient } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handleI18n = createMiddleware(routing);

// Next.js 16 renamed `middleware.ts` to `proxy.ts`.
export default async function proxy(request: NextRequest) {
  const response = handleI18n(request);

  // Refresh the Supabase session; refreshed cookies are written onto the i18n response.
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  await supabase.auth.getUser();

  return response;
}

export const config = {
  // /auth/callback is excluded from locale routing along with api, _next and static files.
  matcher: '/((?!api|trpc|auth|_next|_vercel|.*\\..*).*)',
};
