import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { OG, OG_SIZE, OgText, ogFonts, ovenPoster } from '@/lib/og/render';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Vibery';

/** The site's share image: the open oven poster beside the name and tagline, per locale. */
export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, fonts, poster] = await Promise.all([getTranslations({ locale, namespace: 'Brand' }), ogFonts(), ovenPoster()]);
  const rtl = locale === 'he';
  // The tagline's highlighted word, as in the hero ("App" / "בתנור").
  const mark = rtl ? 'בתנור' : 'App';
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', background: OG.meringue, color: OG.chocolate, padding: '0 64px', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 22, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
          <OgText text={t('name')} gap={20} style={{ fontSize: 132, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.03em' }} />
          <OgText text={t('tagline')} gap={14} mark={mark} style={{ fontSize: 50, fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.01em' }} />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by satori, not the browser */}
        <img src={poster} width={600} height={505} alt="" style={{ flex: 'none' }} />
      </div>
    ),
    { ...size, fonts },
  );
}
