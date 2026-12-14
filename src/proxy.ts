import createMiddleware from 'next-intl/middleware';
import { createServerClient } from '@supabase/ssr';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handleI18n = createMiddleware(routing);

// Next.js 16 renamed `middleware.ts` to `proxy.ts`.
export default async function proxy(request: NextRequest) {
  let response = handleI18n(request);

  // Refresh the Supabase session. Refreshed cookies must reach both the downstream request
  // (so Server Components see the rotated tokens) and the browser response; the i18n response
  // is rebuilt after the request cookies are written so a rewrite carries them.
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = handleI18n(request);
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );
  await supabase.auth.getUser();

  return response;
}

export const config = {
  // /auth/callback and /go/<slug> are excluded from locale routing along with api, _next and static files.
  matcher: '/((?!api|trpc|auth|go(?:\/|$)|_next|_vercel|.*\\..*).*)',
};
