import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';

export default function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations('Brand');

  return (
    <main className="p-8">
      <h1 className="text-5xl font-extrabold">{t('name')}</h1>
      <p className="mt-2 text-xl">{t('tagline')}</p>
    </main>
  );
}
