import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { getAppBySlug } from '@/lib/catalog/app';
import { hasRtl } from '@/lib/catalog/og-text';
import { OG as C, OG_SIZE, OgText, ogFamily, ogFonts } from '@/lib/og/render';
import { createPublicClient } from '@/lib/supabase/public';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Vibery';

async function dataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/png';
    // satori draws PNG, JPEG, GIF and SVG; anything else falls back to the letter tile.
    if (!/^image\/(png|jpe?g|gif|svg\+xml)/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const [app, tBrand, fonts] = await Promise.all([
    getAppBySlug(slug, locale as Locale, createPublicClient()),
    getTranslations({ locale, namespace: 'Brand' }),
    ogFonts(),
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
            <div style={{ width: 190, height: 190, borderRadius: 42, background: '#EDE6FA', border: `2px solid ${C.latte}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 100, fontWeight: 800, fontFamily: ogFamily(name) }}>
              {[...name][0]}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
            <OgText text={name} gap={20} style={{ fontSize: 76, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.03em' }} />
            <OgText text={tagline} gap={10} style={{ fontSize: 36, fontWeight: 500, lineHeight: 1.3, color: C.cocoa }} />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: locale === 'he' ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', borderTop: `2px solid ${C.latte}`, paddingTop: 32 }}>
          <div style={{ fontFamily: 'Bricolage', fontSize: 44, fontWeight: 800, letterSpacing: '-0.02em' }}>Vibery</div>
          <OgText text={tBrand('tagline')} gap={9} mark={locale === 'he' ? 'בתנור' : 'App'} style={{ fontSize: 30, fontWeight: 800 }} />
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
