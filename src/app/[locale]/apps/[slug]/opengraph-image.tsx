import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import type { CSSProperties } from 'react';
import { getAppBySlug } from '@/lib/catalog/app';
import { hasRtl, rtlRuns } from '@/lib/catalog/og-text';
import { createPublicClient } from '@/lib/supabase/public';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Vibery';

// DESIGN.md colours.
const C = { meringue: '#FAF5EC', latte: '#E8DCCB', macaron: '#F9D7DF', chocolate: '#2A1712', cocoa: '#6B4A45', lemon: '#F5E663', sugar: '#FFFFFF' };

async function dataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/png';
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

/** Text that satori can show right to left: RTL words as runs in a reversed, wrapping flex row. */
function OgText({ text, style, gap }: { text: string; style: CSSProperties; gap: number }) {
  if (!hasRtl(text)) return <div style={style}>{text}</div>;
  return (
    <div style={{ ...style, display: 'flex', flexDirection: 'row-reverse', flexWrap: 'wrap', columnGap: gap }}>
      {rtlRuns(text).map((run, i) => (
        <span key={i}>{run}</span>
      ))}
    </div>
  );
}

export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const [app, tBrand] = await Promise.all([
    getAppBySlug(slug, locale as Locale, createPublicClient()),
    getTranslations({ locale: 'en', namespace: 'Brand' }),
  ]);
  const name = app?.name ?? 'Vibery';
  const tagline = app?.tagline ?? tBrand('tagline');
  const icon = await dataUrl(app?.iconUrl ?? null);
  const rtl = app?.contentLang === 'he' || hasRtl(name);

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: C.meringue, padding: 72, color: C.chocolate, position: 'relative' }}>
        <div style={{ position: 'absolute', top: -120, right: -120, width: 360, height: 360, borderRadius: 999, background: C.macaron }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 48, flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'flex-start' }}>
          {icon ? (
            // eslint-disable-next-line @next/next/no-img-element -- rendered by satori, not the browser
            <img src={icon} width={190} height={190} style={{ borderRadius: 42, border: `2px solid ${C.latte}` }} alt="" />
          ) : (
            <div style={{ width: 190, height: 190, borderRadius: 42, background: C.sugar, border: `2px solid ${C.latte}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 100, fontWeight: 800 }}>
              {[...name][0]}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
            <OgText text={name} gap={20} style={{ fontSize: 76, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.03em' }} />
            <OgText text={tagline} gap={10} style={{ fontSize: 36, lineHeight: 1.3, color: C.cocoa }} />
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `2px solid ${C.latte}`, paddingTop: 32 }}>
          <div style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.02em' }}>Vibery</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 30, color: C.chocolate }}>
            What you bake is
            <span style={{ background: C.lemon, padding: '2px 12px', borderRadius: 10, fontWeight: 800 }}>App</span>
            to you
          </div>
        </div>
      </div>
    ),
    size,
  );
}
