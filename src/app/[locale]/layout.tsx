import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bricolage_Grotesque, Rubik, Varela_Round } from 'next/font/google';
import { getDirection, routing, type Locale } from '@/i18n/routing';
import { siteUrl } from '@/lib/site';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import '../globals.css';

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' });
// Varela Round is the Hebrew display face (DESIGN.md); its Hebrew subset carries the glyphs.
const varela = Varela_Round({ subsets: ['latin', 'hebrew'], weight: '400', variable: '--font-varela' });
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

  return (
    <html
      lang={locale}
      dir={getDirection(locale as Locale)}
      className={`${bricolage.variable} ${varela.variable} ${rubik.variable}`}
    >
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <SiteHeader />
          <div className="flex flex-1 flex-col">{children}</div>
          <SiteFooter />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
