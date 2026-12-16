import { describe, expect, it } from 'vitest';
import { getDirection, routing } from './routing';

describe('routing', () => {
  it('getDirection maps locales to directions', () => {
    expect(getDirection('he')).toBe('rtl');
    expect(getDirection('en')).toBe('ltr');
  });
  it('declares en and he with en default', () => {
    expect(routing.locales).toEqual(['en', 'he']);
    expect(routing.defaultLocale).toBe('en');
  });
});
