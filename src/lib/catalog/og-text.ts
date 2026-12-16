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
    // Punctuation closing a Latin run inside RTL text (the comma in "עם AI, שורה") takes the
    // paragraph's direction, so it goes on the run's left: split it off as its own run.
    const ltr = words.slice(i, end + 1).join(' ');
    const m = ltr.match(/^(.*?)([.,;:!?…]+)$/u);
    if (m && m[1]) runs.push(m[1], m[2]);
    else runs.push(ltr);
    i = end + 1;
  }
  return runs;
}

const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };

/**
 * A run in the visual (left-to-right) order satori draws it in: satori shapes every text node left
 * to right, so an RTL word comes out with its letters backwards unless we reverse it ourselves.
 * Hebrew letters don't join, so reversing whole graphemes (with their niqqud) is safe; brackets
 * are mirrored. Runs without RTL letters (Latin words, numbers) are left as they are.
 */
export function visualRun(run: string): string {
  if (!hasRtl(run)) return run;
  const graphemes = [...new Intl.Segmenter('he', { granularity: 'grapheme' }).segment(run)].map((g) => g.segment);
  return graphemes
    .reverse()
    .map((g) => MIRROR[g] ?? g)
    .join('');
}
