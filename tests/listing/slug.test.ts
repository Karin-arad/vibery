import { describe, it, expect } from 'vitest';
import { slugify, uniqueSlug } from '@/lib/listing/slug';

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('My App!')).toBe('my-app');
    expect(slugify('  Foo   Bar--Baz ')).toBe('foo-bar-baz');
  });

  it('falls back to a URL-safe slug for Hebrew', () => {
    const s = slugify('כתיבה חכמה');
    expect(s).toMatch(/^app-[a-z0-9]{6}$/);
  });
});

describe('uniqueSlug', () => {
  it('returns the base slug when free', async () => {
    expect(await uniqueSlug('My App', async () => false)).toBe('my-app');
  });

  it('appends -2, -3 on collision', async () => {
    const taken = new Set(['my-app', 'my-app-2']);
    expect(await uniqueSlug('My App', async (s) => taken.has(s))).toBe('my-app-3');
    expect(await uniqueSlug('My App', async (s) => s === 'my-app')).toBe('my-app-2');
  });
});
