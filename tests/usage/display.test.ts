import { describe, expect, it } from 'vitest';
import { displayCount } from '@/lib/usage/display';

describe('displayCount', () => {
  it.each([
    [0, null],
    [9, null],
    [10, '10+'],
    [49, '10+'],
    [50, '50+'],
    [99, '50+'],
    [100, '100+'],
    [499, '100+'],
    [500, '500+'],
    [999, '500+'],
    [1000, '1K+'],
    [4999, '1K+'],
    [5000, '5K+'],
    [9999, '5K+'],
    [10000, '10K+'],
    [49999, '10K+'],
    [50000, '50K+'],
    [100000, '100K+'],
  ])('%i -> %s', (n, expected) => {
    expect(displayCount(n)).toBe(expected);
  });
});
