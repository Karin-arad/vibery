import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

import { safeNext, signInPath } from '@/lib/auth/session';

describe('safeNext', () => {
  it('keeps same-origin paths', () => {
    expect(safeNext('/en/me', 'en')).toBe('/en/me');
    expect(safeNext('/he/apps/x?y=1#z', 'he')).toBe('/he/apps/x?y=1#z');
  });

  it.each([
    'https://evil.com',
    'http://evil.com/en',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'javascript:alert(1)',
    'evil.com',
    '',
    '/\tevil.com',
    '/\n/evil.com',
  ])('rejects %j', (bad) => {
    expect(safeNext(bad, 'en')).toBe('/en');
  });

  it('falls back to the locale root for null', () => {
    expect(safeNext(null, 'he')).toBe('/he');
  });
});

describe('requireUser', () => {
  it('rejects open redirects and sends signed-out users to sign-in', async () => {
    const { createServerClient } = await import('@/lib/supabase/server');
    vi.mocked(createServerClient).mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: null } }) },
    } as never);
    const { requireUser } = await import('@/lib/auth/session');
    await expect(requireUser('en', 'https://evil.com')).rejects.toThrow(
      `REDIRECT:${signInPath('en', '/en')}`,
    );
    expect(signInPath('en', '/en')).toBe('/en/sign-in?next=%2Fen');
    await expect(requireUser('en', '/en/me')).rejects.toThrow('REDIRECT:/en/sign-in?next=%2Fen%2Fme');
  });
});
