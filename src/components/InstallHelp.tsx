import { useTranslations } from 'next-intl';
import { Icon, type IconName } from './Icon';

/** "How to install" for PWAs: the three common browsers, as a disclosure (no UA sniffing). */
export function InstallHelp() {
  const t = useTranslations('Install');
  const steps: [IconName, 'ios' | 'android' | 'desktop'][] = [
    ['share', 'ios'],
    ['menu', 'android'],
    ['monitor', 'desktop'],
  ];
  return (
    <details className="group rounded-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-small font-semibold text-plum hover:text-plum-deep [&::-webkit-details-marker]:hidden">
        <Icon name="phone" size={17} />
        {t('summary')}
        <Icon name="chevron" size={16} className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-1 flex flex-col gap-3 rounded-sm bg-plum-tint p-4 text-small">
        <p className="text-cocoa">{t('intro')}</p>
        <ul className="flex flex-col gap-3">
          {steps.map(([icon, key]) => (
            <li key={key} className="flex gap-2.5">
              <Icon name={icon} size={18} className="mt-0.5 text-chocolate" />
              <div>
                <p className="font-semibold">{t(key)}</p>
                <p className="text-cocoa">{t(`${key}Steps`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
