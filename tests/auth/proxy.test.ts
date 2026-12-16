import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type SetAll = (c: { name: string; value: string; options?: object }[], h: Record<string, string>) => void;
let refreshed = true;
let mockI18n: (req: NextRequest) => Response;

vi.mock('next-intl/middleware', () => ({
  default: () => (req: NextRequest) => mockI18n(req),
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (_u: string, _k: string, opts: { cookies: { setAll: SetAll } }) => ({
    auth: {
      getUser: async () => {
        if (refreshed) {
          opts.cookies.setAll([{ name: 'sb-auth', value: 'new-token', options: { path: '/' } }], {
            'Cache-Control': 'private, no-store',
          });
        }
        return { data: { user: null } };
      },
    },
  }),
}));

import proxy from '@/proxy';
import { NextResponse } from 'next/server';

describe('proxy session refresh', () => {
  beforeEach(() => {
    refreshed = true;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://x';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'k';
  });

  it('propagates refreshed cookies to the downstream request and the response', async () => {
    let seenByI18n: string | undefined;
    mockI18n = (req) => {
      seenByI18n = req.cookies.get('sb-auth')?.value;
      return NextResponse.next();
    };
    const req = new NextRequest('http://localhost:3000/en', { headers: { cookie: 'sb-auth=old' } });
    const res = await proxy(req);
    expect(seenByI18n).toBe('new-token'); // final i18n response was built after the cookie write
    expect(res.cookies.get('sb-auth')?.value).toBe('new-token');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('keeps the refreshed cookies when next-intl redirects', async () => {
    mockI18n = (req) => NextResponse.redirect(new URL('/en', req.url));
    const req = new NextRequest('http://localhost:3000/', { headers: { cookie: 'sb-auth=old' } });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/en');
    expect(res.cookies.get('sb-auth')?.value).toBe('new-token');
  });

  it('passes the real query string downstream and drops a client-sent copy', async () => {
    let seen: string | null = null;
    mockI18n = (req) => {
      seen = req.headers.get('x-vibery-search');
      return NextResponse.next();
    };
    await proxy(
      new NextRequest('http://localhost:3000/en/apps?category=writing&sort=new', {
        headers: { 'x-vibery-search': 'evil=1' },
      }),
    );
    expect(seen).toBe('category=writing&sort=new');
    await proxy(new NextRequest('http://localhost:3000/en/apps', { headers: { 'x-vibery-search': 'evil=1' } }));
    expect(seen).toBe('');
  });

  it('leaves the response alone when nothing was refreshed', async () => {
    refreshed = false;
    mockI18n = () => NextResponse.next();
    const res = await proxy(new NextRequest('http://localhost:3000/en'));
    expect(res.cookies.get('sb-auth')).toBeUndefined();
  });
});
