import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const exchange = vi.fn();
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

import { GET } from '@/app/auth/callback/route';

const call = (qs: string) => GET(new NextRequest(`http://localhost:3000/auth/callback?${qs}`));

describe('auth callback', () => {
  beforeEach(() => exchange.mockReset());

  it('redirects to the safe next target on success', async () => {
    exchange.mockResolvedValue({ error: null });
    const res = await call('code=abc&next=%2Fhe%2Fme&locale=he');
    expect(exchange).toHaveBeenCalledWith('abc');
    expect(res.headers.get('location')).toBe('http://localhost:3000/he/me');
  });

  it('redirects to the localized sign-in with error=auth on failure', async () => {
    exchange.mockResolvedValue({ error: new Error('bad') });
    const res = await call('code=abc&next=%2Fhe%2Fme&locale=he');
    expect(res.headers.get('location')).toBe('http://localhost:3000/he/sign-in?error=auth');
  });

  it('fails without a code, falling back to the default locale for an invalid one', async () => {
    const res = await call('locale=xx');
    expect(exchange).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toBe('http://localhost:3000/en/sign-in?error=auth');
  });

  it('sends a hostile next to the locale root', async () => {
    exchange.mockResolvedValue({ error: null });
    const res = await call('code=abc&next=https%3A%2F%2Fevil.com&locale=he');
    expect(res.headers.get('location')).toBe('http://localhost:3000/he');
  });
});
