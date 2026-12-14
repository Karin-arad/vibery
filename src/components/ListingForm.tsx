'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { createApp, saveTranslation, updateApp } from '@/lib/listing/actions';
import { appListingSchema, fieldErrors, translationSchema, type AppListingInput, type FieldErrors } from '@/lib/listing/schema';
import { mediaUrl } from '@/lib/catalog/media';
import { priceLabel } from '@/lib/catalog/format';
import type { Locale } from '@/i18n/routing';
import { AppCard } from './AppCard';
import { AppIcon } from './AppIcon';
import { ImageUpload } from './ImageUpload';
import { Icon } from './Icon';
import { buttonPrimary, buttonSecondary } from './ui';
import {
  choiceChip,
  describe,
  Field,
  FormAlert,
  inputClass,
  sectionClass,
  sectionHeading,
  textareaClass,
  useErrorMessage,
} from './form';

export type ListingValues = {
  name: string;
  tagline: string;
  description: string;
  category: string;
  tags: string;
  icon: string[];
  screenshots: string[];
  app_url: string;
  price_type: 'free' | 'paid' | 'freemium';
  price_text: string;
  payment_url: string;
  app_languages: string[];
  source_url: string;
  content_lang: Locale;
};

export type TranslationValues = { name: string; tagline: string; description: string };

type Props = {
  mode: 'create' | 'edit';
  appId?: string;
  status?: 'published' | 'unpublished' | 'hidden';
  userId: string;
  builderName: string;
  categories: { slug: string; label: string }[];
  initial?: Partial<ListingValues>;
  initialTranslation?: TranslationValues | null;
};

const APP_LANGUAGES = ['en', 'he', 'ar', 'ru', 'es', 'fr', 'de'];
const PRICES = ['free', 'paid', 'freemium'] as const;
const EMPTY_TR: TranslationValues = { name: '', tagline: '', description: '' };

/** Order fields are focused in when the action reports errors. */
const FIELD_ORDER = [
  'name', 'app_url', 'tagline', 'description', 'category', 'tags', 'icon_path', 'screenshots',
  'price_type', 'price_text', 'payment_url', 'content_lang', 'app_languages', 'source_url',
  'tr.name', 'tr.tagline', 'tr.description',
];
const fieldId = (key: string) => `f-${key.replace('.', '-').replace('_path', '')}`;

function toInput(v: ListingValues): AppListingInput {
  const paid = v.price_type !== 'free';
  return {
    name: v.name,
    tagline: v.tagline,
    description: v.description,
    category: v.category,
    tags: v.tags.split(/[,،]/).map((s) => s.trim()).filter(Boolean),
    icon_path: v.icon[0] ?? '',
    screenshots: v.screenshots,
    app_url: v.app_url,
    price_type: v.price_type,
    price_text: paid ? v.price_text : '',
    payment_url: paid ? v.payment_url : '',
    app_languages: v.app_languages,
    source_url: v.source_url,
    content_lang: v.content_lang,
  };
}

export function ListingForm({ mode, appId, status, userId, builderName, categories, initial, initialTranslation }: Props) {
  const locale = useLocale() as Locale;
  const t = useTranslations('Listing');
  const tPrice = useTranslations('Price');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const langNames = new Intl.DisplayNames([locale], { type: 'language' });

  const [v, setV] = useState<ListingValues>({
    name: '', tagline: '', description: '', category: '', tags: '', icon: [], screenshots: [], app_url: '',
    price_type: 'free', price_text: '', payment_url: '', app_languages: [], source_url: '', content_lang: locale,
    ...initial,
  });
  const [tr, setTr] = useState<TranslationValues>(initialTranslation ?? EMPTY_TR);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const previewRef = useRef<HTMLElement>(null);

  const other: Locale = v.content_lang === 'en' ? 'he' : 'en';
  const otherName = langNames.of(other) ?? other;
  const set = <K extends keyof ListingValues>(key: K, value: ListingValues[K]) => setV((s) => ({ ...s, [key]: value }));
  // The other-language fields are labelled by the listing language; switching it would mislabel their text.
  function changeContentLang(l: Locale) {
    if (l === v.content_lang) return;
    set('content_lang', l);
    setTr(EMPTY_TR);
  }
  const err = (key: string) => errorMessage(key, errors[key]);
  const ctl = (key: string, hint?: unknown) => describe(fieldId(key), err(key), hint);
  const categoryLabel = categories.find((c) => c.slug === v.category)?.label ?? '';
  const card = {
    slug: '',
    name: v.name.trim() || t('namePlaceholder'),
    tagline: v.tagline.trim() || t('taglinePlaceholder'),
    iconUrl: mediaUrl(v.icon[0]),
    category: v.category,
    priceType: v.price_type,
    priceText: v.price_text,
    contentLang: v.content_lang,
    createdAt: new Date().toISOString(),
    builderId: userId,
    builderName,
    usage: null,
    ratingAvg: null,
    ratingCount: 0,
  };

  function showErrors(next: FieldErrors) {
    setErrors(next);
    setPending(false);
    const first = FIELD_ORDER.find((k) => next[k]);
    if (first) requestAnimationFrame(() => document.getElementById(fieldId(first))?.focus());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setErrors({});
    const input = toInput(v);
    const trFilled = Object.values(tr).some((s) => s.trim());

    // The translation is saved after the listing, so check it first: never publish half a form.
    if (trFilled) {
      const parsed = translationSchema.safeParse(tr);
      if (!parsed.success) {
        const trErrors = Object.fromEntries(Object.entries(fieldErrors(parsed.error.issues)).map(([k, val]) => [`tr.${k}`, val]));
        const listing = appListingSchema.safeParse(input);
        return showErrors({ ...(listing.success ? {} : fieldErrors(listing.error.issues)), ...trErrors });
      }
    }

    const res = mode === 'create' ? await createApp(input) : await updateApp(appId!, input);
    if ('errors' in res) return showErrors(res.errors);

    if (trFilled || (mode === 'edit' && initialTranslation)) {
      const saved = await saveTranslation(res.id, other, tr);
      if ('errors' in saved) {
        if (mode === 'create') return router.push(`/${locale}/me/apps/${res.id}/edit`);
        return showErrors(Object.fromEntries(Object.entries(saved.errors).map(([k, val]) => [k === 'form' ? k : `tr.${k}`, val])));
      }
    }
    router.push(mode === 'edit' && status !== 'published' ? `/${locale}/me` : `/${locale}/apps/${res.slug}`);
    router.refresh();
  }

  function togglePreview() {
    setShowPreview((s) => !s);
    if (!showPreview) requestAnimationFrame(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  const hasErrors = Object.keys(errors).length > 0;
  const textProps = { lang: v.content_lang, dir: 'auto' as const };

  return (
    <div className="flex flex-col gap-8 md:flex-row md:items-start md:gap-12">
      <form noValidate onSubmit={onSubmit} className="flex min-w-0 flex-1 flex-col gap-7">
        <section aria-labelledby="basics" className={sectionClass}>
          <h2 id="basics" className={sectionHeading}>{t('basics')}</h2>
          <div className="grid gap-5 md:grid-cols-2">
            <Field id={fieldId('name')} label={t('name')} hint={t('nameHint')} error={err('name')}>
              <input {...ctl('name', true)} {...textProps} value={v.name} maxLength={120} onChange={(e) => set('name', e.target.value)} className={inputClass} />
            </Field>
            <Field id={fieldId('app_url')} label={t('appUrl')} error={err('app_url')}>
              <input {...ctl('app_url')} type="url" inputMode="url" dir="ltr" placeholder="https://" value={v.app_url} onChange={(e) => set('app_url', e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field id={fieldId('tagline')} label={t('tagline')} hint={t('taglineCount', { count: [...v.tagline.trim()].length })} error={err('tagline')}>
            <input {...ctl('tagline', true)} {...textProps} value={v.tagline} maxLength={160} onChange={(e) => set('tagline', e.target.value)} className={inputClass} />
          </Field>
          <Field id={fieldId('description')} label={t('description')} error={err('description')}>
            <textarea {...ctl('description')} {...textProps} rows={5} placeholder={t('descriptionPlaceholder')} value={v.description} onChange={(e) => set('description', e.target.value)} className={textareaClass} />
          </Field>
          <div className="grid gap-5 md:grid-cols-2">
            <Field id={fieldId('category')} label={t('category')} error={err('category')}>
              <div className="relative">
                <select {...ctl('category')} value={v.category} onChange={(e) => set('category', e.target.value)} className={`${inputClass} appearance-none pe-10`}>
                  <option value="" disabled>{t('chooseCategory')}</option>
                  {categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
                </select>
                <Icon name="chevron" className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-cocoa" />
              </div>
            </Field>
            <Field id={fieldId('tags')} label={t('tags')} hint={t('tagsHint')} error={err('tags')} optional={t('optional')}>
              <input {...ctl('tags', true)} {...textProps} placeholder={t('tagsPlaceholder')} value={v.tags} onChange={(e) => set('tags', e.target.value)} className={inputClass} />
            </Field>
          </div>
        </section>

        <section aria-labelledby="media" className={sectionClass}>
          <h2 id="media" className={sectionHeading}>{t('media')}</h2>
          <div className="flex flex-col gap-2">
            <span id="icon-label" className="text-small font-semibold">{t('icon')}</span>
            <ImageUpload kind="icon" userId={userId} max={1} paths={v.icon} onChange={(p) => set('icon', p)} error={err('icon_path')} inputId={fieldId('icon_path')} describedBy="icon-label media-hint" />
          </div>
          <div className="flex flex-col gap-2">
            <span id="screenshots-label" className="text-small font-semibold">{t('screenshots')}</span>
            <ImageUpload kind="screenshot" userId={userId} max={6} paths={v.screenshots} onChange={(p) => set('screenshots', p)} error={err('screenshots')} inputId={fieldId('screenshots')} describedBy="screenshots-label media-hint" />
          </div>
          <span id="media-hint" className="text-label font-normal text-cocoa">{t('mediaHint')}</span>
        </section>

        <section aria-labelledby="price" className={sectionClass}>
          <h2 id="price" className={sectionHeading}>{t('price')}</h2>
          <div role="radiogroup" aria-labelledby="price" className="flex flex-wrap gap-2">
            {PRICES.map((p) => (
              <label key={p} className={choiceChip}>
                <input type="radio" name="price_type" value={p} checked={v.price_type === p} onChange={() => set('price_type', p)} className="sr-only" />
                {v.price_type === p && <Icon name="check" size={15} />}
                {t(`price_${p}`)}
              </label>
            ))}
          </div>
          {v.price_type !== 'free' && (
            <div className="grid gap-5 md:grid-cols-2">
              <Field id={fieldId('price_text')} label={t('priceText')} error={err('price_text')} optional={t('optional')}>
                <input {...ctl('price_text')} dir="auto" placeholder={t('priceTextPlaceholder')} value={v.price_text} onChange={(e) => set('price_text', e.target.value)} className={inputClass} />
              </Field>
              <Field id={fieldId('payment_url')} label={t('paymentUrl')} error={err('payment_url')} optional={t('optional')}>
                <input {...ctl('payment_url')} type="url" inputMode="url" dir="ltr" placeholder="https://" value={v.payment_url} onChange={(e) => set('payment_url', e.target.value)} className={inputClass} />
              </Field>
            </div>
          )}
          <p className="text-small text-cocoa">{t('priceHint')}</p>
        </section>

        <section aria-labelledby="details" className={sectionClass}>
          <h2 id="details" className={sectionHeading}>{t('details')}</h2>
          <div className="flex flex-col gap-2">
            <span id="content-lang" className="text-small font-semibold">{t('contentLang')}</span>
            <div role="radiogroup" aria-labelledby="content-lang" className="flex flex-wrap gap-2">
              {(['en', 'he'] as const).map((l) => (
                <label key={l} className={choiceChip} lang={l}>
                  <input type="radio" name="content_lang" value={l} checked={v.content_lang === l} onChange={() => changeContentLang(l)} className="sr-only" />
                  {v.content_lang === l && <Icon name="check" size={15} />}
                  {new Intl.DisplayNames([l], { type: 'language' }).of(l)}
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span id="app-languages" className="text-small font-semibold">
              {t('appLanguages')}
              <span className="ms-2 font-normal text-cocoa">{t('optional')}</span>
            </span>
            <div role="group" aria-labelledby="app-languages" className="flex flex-wrap gap-2">
              {APP_LANGUAGES.map((l) => {
                const on = v.app_languages.includes(l);
                return (
                  <label key={l} className={choiceChip}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => set('app_languages', on ? v.app_languages.filter((x) => x !== l) : [...v.app_languages, l])}
                      className="sr-only"
                    />
                    {on && <Icon name="check" size={15} />}
                    {langNames.of(l)}
                  </label>
                );
              })}
            </div>
          </div>
          <Field id={fieldId('source_url')} label={t('sourceUrl')} error={err('source_url')} optional={t('optional')}>
            <input {...ctl('source_url')} type="url" inputMode="url" dir="ltr" placeholder="https://" value={v.source_url} onChange={(e) => set('source_url', e.target.value)} className={inputClass} />
          </Field>
        </section>

        <details open={Boolean(initialTranslation) || ['tr.name', 'tr.tagline', 'tr.description'].some((k) => errors[k])} className={`${sectionClass} group gap-0 open:gap-5`}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span className={sectionHeading}>{t('otherLanguage')} <span lang={other}>({otherName})</span></span>
            <Icon name="chevron" className="transition-transform group-open:rotate-180" />
          </summary>
          <p className="text-small text-cocoa">{t('otherLanguageHint', { language: otherName })}</p>
          <Field id={fieldId('tr.name')} label={t('otherName', { language: otherName })} error={err('tr.name')}>
            <input {...ctl('tr.name')} lang={other} dir="auto" value={tr.name} onChange={(e) => setTr({ ...tr, name: e.target.value })} className={inputClass} />
          </Field>
          <Field id={fieldId('tr.tagline')} label={t('otherTagline', { language: otherName })} error={err('tr.tagline')}>
            <input {...ctl('tr.tagline')} lang={other} dir="auto" value={tr.tagline} onChange={(e) => setTr({ ...tr, tagline: e.target.value })} className={inputClass} />
          </Field>
          <Field id={fieldId('tr.description')} label={t('otherDescription', { language: otherName })} error={err('tr.description')}>
            <textarea {...ctl('tr.description')} lang={other} dir="auto" rows={4} value={tr.description} onChange={(e) => setTr({ ...tr, description: e.target.value })} className={textareaClass} />
          </Field>
        </details>

        {showPreview && (
          <section ref={previewRef} aria-labelledby="preview-title" className={`${sectionClass} scroll-mt-24 shadow-lift`}>
            <h2 id="preview-title" className="text-label text-cocoa">{t('previewTitle')}</h2>
            <div className="flex items-center gap-4">
              <AppIcon src={mediaUrl(v.icon[0])} name={card.name} size={76} />
              <div className="flex min-w-0 flex-col gap-1">
                <p {...textProps} className="font-heading text-headline [overflow-wrap:anywhere]">{card.name}</p>
                <p {...textProps} className="text-cocoa">{card.tagline}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-small text-cocoa">
              {categoryLabel && <span>{categoryLabel}</span>}
              <span dir="auto" className="font-semibold text-chocolate">{priceLabel(v.price_type, v.price_text, tPrice)}</span>
            </div>
            {v.screenshots.length > 0 && (
              <ul className="flex gap-3 overflow-x-auto pb-1">
                {v.screenshots.map((p, i) => (
                  <li key={p} className="flex-none">
                    {/* eslint-disable-next-line @next/next/no-img-element -- builder media from storage */}
                    <img src={mediaUrl(p) ?? ''} alt={t('screenshotAlt', { n: i + 1 })} className="h-[260px] w-auto rounded-md border border-latte" />
                  </li>
                ))}
              </ul>
            )}
            {v.description.trim() && <p {...textProps} className="max-w-[68ch] whitespace-pre-line">{v.description}</p>}
          </section>
        )}

        {hasErrors && <FormAlert>{errors.form ? errorMessage('form', errors.form) : t('errorSummary')}</FormAlert>}

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={pending} className={`${buttonPrimary} disabled:opacity-60`}>
            {pending ? (mode === 'create' ? t('publishing') : t('saving')) : mode === 'create' ? t('publish') : t('save')}
          </button>
          <button type="button" onClick={togglePreview} aria-expanded={showPreview} className={buttonSecondary}>
            <Icon name="eye" />
            {showPreview ? t('closePreview') : t('preview')}
          </button>
          {mode === 'edit' && (
            <a href={`/${locale}/me`} className={buttonSecondary}>{t('cancel')}</a>
          )}
        </div>
      </form>

      <aside className="flex flex-none flex-col gap-3 max-md:hidden md:sticky md:top-[92px] md:w-[320px]">
        <h2 className="text-small font-semibold text-cocoa">{t('shelfPreview')}</h2>
        <AppCard app={card} categoryLabel={categoryLabel} preview />
        <p className="rounded-md bg-macaron p-4 text-small">{t('tip')}</p>
      </aside>
    </div>
  );
}
