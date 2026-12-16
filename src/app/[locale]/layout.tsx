import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bricolage_Grotesque, Rubik } from 'next/font/google';
import { getDirection, routing, type Locale } from '@/i18n/routing';
import { siteUrl } from '@/lib/site';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import '../globals.css';

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' });
// Rubik is the Hebrew face for display (800), headings (700) and body (DESIGN.md).
const rubik = Rubik({ subsets: ['latin', 'hebrew'], variable: '--font-rubik' });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Brand' });
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: `${t('name')} - ${t('tagline')}`, template: `%s - ${t('name')}` },
    openGraph: { siteName: 'Vibery', locale: locale === 'he' ? 'he_IL' : 'en_US' },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const tNav = await getTranslations({ locale, namespace: 'Nav' });

  return (
    <html
      lang={locale}
      dir={getDirection(locale as Locale)}
      className={`${bricolage.variable} ${rubik.variable}`}
    >
      <body className="flex min-h-dvh flex-col">
        {/* The first tab stop on every page, before the wordmark. */}
        <a href="#content" className="skip-to-content">
          {tNav('skipToContent')}
        </a>
        <NextIntlClientProvider>
          <SiteHeader />
          <div id="content" tabIndex={-1} className="flex flex-1 scroll-mt-[69px] flex-col outline-none">
            {children}
          </div>
          <SiteFooter />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
