'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ErrorKey } from '@/lib/listing/schema';
import { Icon } from './Icon';

/** DESIGN.md input: Sugar, 1px Latte, 10px radius, 48px tall; Plum on focus, Raspberry on error. */
export const inputClass =
  'min-h-12 w-full rounded-sm border border-latte bg-sugar px-3.5 text-[15px] text-chocolate placeholder:text-cocoa focus:border-plum aria-invalid:border-raspberry';
export const textareaClass = `${inputClass} min-h-[120px] py-3 resize-y`;
export const sectionClass = 'flex flex-col gap-5 rounded-lg border border-latte bg-sugar p-5 md:p-7';
export const sectionHeading = 'font-heading text-title';

/** A pill radio/checkbox: the native input stays (keyboard, forms), the label looks like a chip. */
export const choiceChip =
  'relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-pill border border-latte bg-sugar px-3.5 text-small text-chocolate transition-colors hover:bg-plum-tint has-checked:border-chocolate has-checked:bg-chocolate has-checked:font-semibold has-checked:text-sugar has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-plum';

const MAX: Record<string, number> = {
  name: 60, tagline: 80, description: 5000, price_text: 60, app_url: 2048, payment_url: 2048, source_url: 2048,
  display_name: 60, bio: 300, tags: 5, links: 5, screenshots: 6,
};

const SPECIFIC: Record<string, Partial<Record<ErrorKey, string>>> = {
  icon_path: { required: 'iconRequired', invalid: 'iconInvalid' },
  screenshots: { tooFew: 'screenshotsTooFew', tooMany: 'screenshotsTooMany', invalid: 'screenshotsInvalid' },
  category: { required: 'categoryRequired', invalid: 'categoryRequired' },
  tags: { tooMany: 'tagsTooMany', tooLong: 'tagsTooLong' },
};

/** Translates an action's error key for a field (`tr.name`, `links.2` use their base field). */
export function useErrorMessage() {
  const t = useTranslations('Errors');
  return (field: string, key: string | undefined): string | undefined => {
    if (!key) return undefined;
    const base = field.replace(/^tr\./, '').split('.')[0];
    const specific = SPECIFIC[base]?.[key as ErrorKey];
    if (specific) return t(specific as 'iconRequired');
    if (key === 'tooLong' || key === 'tooMany') return t(key, { max: MAX[base] ?? '' });
    if (t.has(key as 'required')) return t(key as 'required');
    return t('invalid');
  };
}

export function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <span id={id} className="flex items-start gap-1.5 text-label font-normal text-raspberry">
      <Icon name="x" size={14} className="mt-0.5" />
      <span>{children}</span>
    </span>
  );
}

/** Label above, control, then hint and/or error (both wired via aria-describedby by the caller). */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  optional,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-semibold">
        {label}
        {optional && <span className="ms-2 font-normal text-cocoa">{optional}</span>}
      </label>
      {children}
      {error ? <ErrorText id={`${id}-error`}>{error}</ErrorText> : hint ? <span id={`${id}-hint`} className="text-label font-normal text-cocoa">{hint}</span> : null}
    </div>
  );
}

/** aria props for a control inside <Field>. */
export function describe(id: string, error?: string, hint?: unknown) {
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  } as const;
}

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-center gap-2 rounded-md border border-raspberry bg-sugar px-4 py-3 font-semibold text-raspberry">
      <Icon name="alert" />
      {children}
    </p>
  );
}
