import { useLocale, useTranslations } from 'next-intl';
import { buttonPrimary } from '@/components/ui';

export default function NotFound() {
  const t = useTranslations('NotFound');
  const locale = useLocale();
  return (
    <main className="shell flex flex-1 flex-col items-start justify-center gap-5 py-20">
      <h1 className="font-heading text-headline">{t('title')}</h1>
      <p className="max-w-[48ch] text-lead text-cocoa">{t('body')}</p>
      <a href={`/${locale}/apps`} className={buttonPrimary}>
        {t('back')}
      </a>
    </main>
  );
}
