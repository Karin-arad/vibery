import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CSSProperties, ReactNode } from 'react';
import { hasRtl, rtlRuns, visualRun } from '@/lib/catalog/og-text';

/** OG image size (1200 x 630) and the DESIGN.md colours they use. */
export const OG_SIZE = { width: 1200, height: 630 };
export const OG = { meringue: '#FAF5EC', latte: '#E8DCCB', macaron: '#F9D7DF', chocolate: '#2A1712', cocoa: '#6B4A45', lemon: '#F5E663', sugar: '#FFFFFF' };

const asset = (name: string) => readFile(join(process.cwd(), 'assets/og', name));

/**
 * The fonts for ImageResponse (satori takes TTF, not woff2): Rubik for Hebrew (and as the fallback
 * for anything Bricolage lacks), Bricolage Grotesque 800 for the Latin wordmark and titles.
 */
export async function ogFonts() {
  const [rubik500, rubik800, bricolage800] = await Promise.all([
    asset('Rubik-Medium.ttf'),
    asset('Rubik-ExtraBold.ttf'),
    asset('BricolageGrotesque-ExtraBold.ttf'),
  ]);
  return [
    { name: 'Bricolage', data: bricolage800, weight: 800 as const, style: 'normal' as const },
    { name: 'Rubik', data: rubik500, weight: 500 as const, style: 'normal' as const },
    { name: 'Rubik', data: rubik800, weight: 800 as const, style: 'normal' as const },
  ];
}

/** The oven poster (open, on meringue) as a data URL: satori draws JPEG and PNG, not WebP. */
export async function ovenPoster() {
  return `data:image/jpeg;base64,${(await asset('oven-poster.jpg')).toString('base64')}`;
}

/** The font stack for a run of text: Rubik for Hebrew, Bricolage then Rubik for Latin. */
export const ogFamily = (text: string) => (hasRtl(text) ? 'Rubik' : 'Bricolage, Rubik');

/**
 * Text that satori shows in the right order. satori has no bidi algorithm, so RTL text is laid
 * out as its word runs in a reversed, wrapping flex row, each RTL word's letters reversed into
 * visual order (see og-text.ts). `mark` wraps one word
 * (without trailing punctuation) in the lemon highlighter, as the site's tagline does.
 */
export function OgText({ text, style, gap, mark }: { text: string; style: CSSProperties; gap: number; mark?: string }) {
  const rtl = hasRtl(text);
  let runs = rtl ? rtlRuns(text) : text.split(/\s+/).filter(Boolean);
  // In RTL, punctuation closing a Latin run sits against that run's left edge (",AI").
  if (rtl) {
    runs = runs.reduce<string[]>((out, run) => {
      const prev = out[out.length - 1];
      if (prev && /^[.,;:!?…]+$/u.test(run) && !hasRtl(prev)) out[out.length - 1] = `${run}${prev}`;
      else out.push(run);
      return out;
    }, []);
  }
  const markStyle: CSSProperties = { background: OG.lemon, padding: '0 0.16em', borderRadius: '0.18em' };
  const pieces: ReactNode[] = [];
  runs.forEach((run, i) => {
    const m = mark ? run.match(new RegExp(`^(${mark})(\\p{P}*)$`, 'u')) : null;
    if (m) {
      // The mark, then its punctuation after it in reading order.
      pieces.push(
        <div key={i} style={{ display: 'flex', flexDirection: rtl ? 'row-reverse' : 'row' }}>
          <span style={markStyle}>{visualRun(m[1])}</span>
          {m[2] && <span>{m[2]}</span>}
        </div>,
      );
    } else pieces.push(<span key={i}>{visualRun(run)}</span>);
  });
  return (
    <div
      style={{
        fontFamily: ogFamily(text),
        ...style,
        display: 'flex',
        flexDirection: rtl ? 'row-reverse' : 'row',
        flexWrap: 'wrap',
        columnGap: gap,
        justifyContent: 'flex-start',
      }}
    >
      {pieces}
    </div>
  );
}
