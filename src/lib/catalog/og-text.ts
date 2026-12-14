// satori (next/og) lays text out left to right with no bidi algorithm, so a Hebrew sentence
// comes out with its words in reverse order. OG images render RTL text as these runs inside a
// `flex-direction: row-reverse; flex-wrap: wrap` container instead.

const RTL = /[֐-׿؀-ۿݐ-ݿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-z0-9À-ɏ]/;

/** True when the text contains Hebrew or Arabic letters. */
export function hasRtl(text: string): boolean {
  return RTL.test(text);
}

/**
 * The words of RTL text in reading order, with each run of left-to-right words (and the neutral
 * words between them) joined so it keeps its own order, e.g. "עם AI tools היום" →
 * ["עם", "AI tools", "היום"].
 */
export function rtlRuns(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const kind = (w: string) => (RTL.test(w) ? 'rtl' : LTR.test(w) ? 'ltr' : 'neutral');
  const runs: string[] = [];
  let i = 0;
  while (i < words.length) {
    if (kind(words[i]) !== 'ltr') {
      runs.push(words[i++]);
      continue;
    }
    // Extend to the last LTR word reachable through LTR or neutral words.
    let end = i;
    for (let j = i + 1; j < words.length && kind(words[j]) !== 'rtl'; j++) {
      if (kind(words[j]) === 'ltr') end = j;
    }
    runs.push(words.slice(i, end + 1).join(' '));
    i = end + 1;
  }
  return runs;
}
