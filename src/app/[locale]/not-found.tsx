import { useLocale, useTranslations } from 'next-intl';
import { buttonPrimary } from '@/components/ui';

/** The 404, in the site's voice: a cold, closed oven and a way back to the shelf (HTTP 404). */
export default function NotFound() {
  const t = useTranslations('NotFound');
  const locale = useLocale();
  return (
    <main className="shell flex flex-1 flex-col items-center justify-center gap-5 py-14 text-center md:py-20">
      {/* Decorative: the closed oven render, with no fire in it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a static still, sized by CSS */}
      <img
        src="/hero/oven-closed.webp"
        srcSet="/hero/oven-closed.webp 1x, /hero/oven-closed@2x.webp 2x"
        alt=""
        width={1080}
        height={827}
        className="h-auto w-[min(440px,90vw)] opacity-90 saturate-[0.6]"
      />
      <h1 className="font-heading text-[clamp(2.25rem,5vw,3.75rem)] font-extrabold leading-none tracking-[-0.02em]">{t('title')}</h1>
      <p className="max-w-[44ch] text-lead text-cocoa">{t('body')}</p>
      <a href={`/${locale}#shelf`} className={buttonPrimary}>
        {t('back')}
      </a>
    </main>
  );
}
