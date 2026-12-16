import { useLocale, useTranslations } from 'next-intl';
import type { AppCard as AppCardData } from '@/lib/catalog/search';
import { isFresh, localizeCount, priceLabel } from '@/lib/catalog/format';
import type { Locale } from '@/i18n/routing';
import { AppIcon } from './AppIcon';

/** The signature card: one link to the app page; the Open action lives on the app page. */
export function AppCard({
  app,
  categoryLabel,
  preview = false,
  morph = false,
}: {
  app: AppCardData;
  categoryLabel: string;
  preview?: boolean;
  /** Name the icon and title for the view transition into the app page (once per page per app). */
  morph?: boolean;
}) {
  const locale = useLocale() as Locale;
  const t = useTranslations('Card');
  const tPrice = useTranslations('Price');
  // The submit form's live preview renders the same card without the link.
  const Root = preview ? 'div' : 'a';
  // The whole card follows the app's own language (a Hebrew listing on /en reads right to left).
  const dir = app.contentLang === 'he' ? 'rtl' : 'ltr';
  const vt = (part: string) => (morph ? { viewTransitionName: `${part}-${app.slug}` } : undefined);
  return (
    <Root
      href={preview ? undefined : `/${locale}/apps/${app.slug}`}
      dir={dir}
      data-app-card={preview ? undefined : ''}
      data-category={app.category}
      data-price={app.priceType}
      className="group flex min-w-0 flex-col gap-3 rounded-md border border-latte bg-sugar p-[18px] text-chocolate no-underline transition-[box-shadow,transform] duration-200 hover:text-chocolate hover:shadow-lift focus-visible:shadow-lift motion-safe:hover:-translate-y-0.5 motion-safe:focus-visible:-translate-y-0.5"
    >
      <div className="flex items-center gap-3">
        <AppIcon src={app.iconUrl} name={app.name} size={56} style={vt('app-icon')} />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <h3 dir="auto" lang={app.contentLang} style={vt('app-name')} className="font-heading text-title [overflow-wrap:anywhere]">
            {app.name}
          </h3>
          {isFresh(app.createdAt) && (
            <span className="rounded-pill bg-lemon px-2.5 py-0.5 text-[12px] font-semibold leading-tight text-chocolate">
              {t('fresh')}
            </span>
          )}
        </div>
      </div>
      <p dir="auto" lang={app.contentLang} className="line-clamp-2 text-small text-cocoa">
        {app.tagline}
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-label font-normal text-cocoa">
        {app.usage && <span>{t('uses', { count: localizeCount(app.usage, locale) })}</span>}
        {categoryLabel && <span>{categoryLabel}</span>}
        <span dir="auto" className="font-semibold text-chocolate">
          {priceLabel(app.priceType, app.priceText, tPrice)}
        </span>
      </div>
      <p className="mt-auto text-label font-normal text-cocoa">
        {t('bakedBy', { name: app.builderName })}
      </p>
    </Root>
  );
}
