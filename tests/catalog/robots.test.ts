import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';

afterEach(() => vi.unstubAllEnvs());

describe('robots', () => {
  it('allows everything but the /go/ redirects and points to the sitemap in production and outside Vercel', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://vibery.test');
    for (const env of ['production', '']) {
      vi.stubEnv('VERCEL_ENV', env);
      expect(robots()).toEqual({
        rules: { userAgent: '*', allow: '/', disallow: '/go/' },
        sitemap: 'https://vibery.test/sitemap.xml',
      });
    }
  });

  it.each(['preview', 'development'])('disallows everything on %s deployments', (env) => {
    vi.stubEnv('VERCEL_ENV', env);
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });
});
