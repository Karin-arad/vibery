import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mediaUrl } from '@/lib/catalog/media';

const BASE = 'http://localhost:54321/storage/v1/object/public/app-media';

beforeAll(() => vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321/'));
afterAll(() => vi.unstubAllEnvs());

describe('mediaUrl', () => {
  it('encodes each path segment', () => {
    expect(mediaUrl('u1/icon one.png')).toBe(`${BASE}/u1/icon%20one.png`);
    expect(mediaUrl('u1/a?b#c.png')).toBe(`${BASE}/u1/a%3Fb%23c.png`);
    expect(mediaUrl(null)).toBeNull();
    expect(mediaUrl('')).toBeNull();
  });

  it('refuses paths that could leave the bucket', () => {
    for (const p of ['u1/../../secret', '../x.png', 'u1/./x.png', 'u1//x.png', '/x.png', 'u1/x\\..\\y']) {
      expect(mediaUrl(p), p).toBeNull();
    }
  });

  it('never produces a URL outside the bucket', () => {
    const url = mediaUrl('u1/a%2F..%2Fb.png');
    expect(url === null || new URL(url).pathname.startsWith('/storage/v1/object/public/app-media/')).toBe(true);
  });
});
