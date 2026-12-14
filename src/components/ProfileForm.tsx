'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { updateProfile } from '@/lib/listing/actions';
import type { FieldErrors } from '@/lib/listing/schema';
import { describe, Field, FormAlert, inputClass, sectionClass, textareaClass, useErrorMessage } from './form';
import { Icon } from './Icon';
import { buttonPrimary, buttonSecondary } from './ui';

const MAX_LINKS = 5;
const ORDER = ['display_name', 'bio', ...Array.from({ length: MAX_LINKS }, (_, i) => `links.${i}`), 'links'];
const id = (key: string) => `p-${key.replace('.', '-')}`;

export function ProfileForm({ initial }: { initial: { display_name: string; bio: string; links: string[] } }) {
  const t = useTranslations('Profile');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [name, setName] = useState(initial.display_name);
  const [bio, setBio] = useState(initial.bio);
  const [links, setLinks] = useState(initial.links.length ? initial.links : ['']);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const err = (key: string) => errorMessage(key, errors[key]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setSaved(false);
    const res = await updateProfile({ display_name: name, bio, links });
    setPending(false);
    if ('errors' in res) {
      setErrors(res.errors);
      const first = ORDER.find((k) => res.errors[k]);
      if (first) document.getElementById(id(first === 'links' ? 'links.0' : first))?.focus();
      return;
    }
    setErrors({});
    setSaved(true);
    router.refresh();
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <div className={sectionClass}>
        <Field id={id('display_name')} label={t('displayName')} hint={t('displayNameHint')} error={err('display_name')}>
          <input {...describe(id('display_name'), err('display_name'), true)} dir="auto" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <Field id={id('bio')} label={t('bio')} hint={t('bioCount', { count: [...bio.trim()].length })} error={err('bio')}>
          <textarea {...describe(id('bio'), err('bio'), true)} dir="auto" rows={4} value={bio} onChange={(e) => setBio(e.target.value)} className={textareaClass} />
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1.5 text-small font-semibold">{t('links')}</legend>
          <p id="links-hint" className="text-label font-normal text-cocoa">{t('linksHint')}</p>
          {links.map((l, i) => {
            const key = `links.${i}`;
            const message = err(key) ?? (i === 0 ? err('links') : undefined);
            return (
              <div key={i} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <label htmlFor={id(key)} className="sr-only">{t('link', { n: i + 1 })}</label>
                  <input
                    {...describe(id(key), message)}
                    type="url"
                    inputMode="url"
                    dir="ltr"
                    placeholder="https://"
                    value={l}
                    onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
                    className={inputClass}
                  />
                  {links.length > 1 && (
                    <button
                      type="button"
                      aria-label={t('removeLink', { n: i + 1 })}
                      onClick={() => setLinks(links.filter((_, j) => j !== i))}
                      className="inline-flex size-12 flex-none items-center justify-center rounded-pill border border-latte bg-sugar text-chocolate hover:bg-plum-tint"
                    >
                      <Icon name="x" size={16} />
                    </button>
                  )}
                </div>
                {message && (
                  <span id={`${id(key)}-error`} className="flex items-start gap-1.5 text-label font-normal text-raspberry">
                    <Icon name="x" size={14} className="mt-0.5" />
                    {message}
                  </span>
                )}
              </div>
            );
          })}
          {links.length < MAX_LINKS && (
            <button type="button" onClick={() => setLinks([...links, ''])} className={`${buttonSecondary} self-start`}>
              <Icon name="plus" />
              {t('addLink')}
            </button>
          )}
        </fieldset>
      </div>
      {errors.form && <FormAlert>{errorMessage('form', errors.form)}</FormAlert>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${buttonPrimary} disabled:opacity-60`}>
          {pending ? t('saving') : t('save')}
        </button>
        {saved && <p role="status" className="flex items-center gap-1.5 font-semibold"><Icon name="check" />{t('saved')}</p>}
      </div>
    </form>
  );
}
