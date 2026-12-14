import { describe, expect, it } from 'vitest';
import { hasRtl, rtlRuns } from '@/lib/catalog/og-text';

// satori has no bidi: RTL text is laid out as word runs in a row-reverse flex container, so the
// runs come back in logical (reading) order and the first one ends up on the right.
describe('rtlRuns', () => {
  it('splits Hebrew text into words in reading order', () => {
    expect(rtlRuns('כותבים שיר ביחד')).toEqual(['כותבים', 'שיר', 'ביחד']);
  });

  it('keeps a run of Latin words together, in their own order', () => {
    expect(rtlRuns('כותבים שיר עם AI tools היום')).toEqual(['כותבים', 'שיר', 'עם', 'AI tools', 'היום']);
    expect(rtlRuns('A - B שלום')).toEqual(['A - B', 'שלום']);
  });

  it('leaves a neutral word between Latin and Hebrew on its own', () => {
    expect(rtlRuns('AI - כלי')).toEqual(['AI', '-', 'כלי']);
  });

  it('collapses extra whitespace', () => {
    expect(rtlRuns('  שורה   אחרי\nשורה ')).toEqual(['שורה', 'אחרי', 'שורה']);
  });
});

describe('hasRtl', () => {
  it('detects Hebrew and Arabic letters', () => {
    expect(hasRtl('Pocket Poet')).toBe(false);
    expect(hasRtl('משורר כיס')).toBe(true);
    expect(hasRtl('Recipe מתכון')).toBe(true);
    expect(hasRtl('مرحبا')).toBe(true);
  });
});
