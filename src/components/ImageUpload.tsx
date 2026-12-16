'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createBrowserClient } from '@/lib/supabase/browser';
import { mediaUrl } from '@/lib/catalog/media';
import { ErrorText } from './form';
import { Icon } from './Icon';

const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_MB = { icon: 2, screenshot: 5 } as const;

type Props = {
  kind: 'icon' | 'screenshot';
  userId: string;
  /** Storage paths in app-media, in display order. */
  paths: string[];
  onChange: (paths: string[]) => void;
  max: number;
  /** Translated error from the server action for this field. */
  error?: string;
  /** id the form focuses when this field has an error. */
  inputId: string;
  describedBy?: string;
};

/**
 * Uploads straight from the browser to `app-media/{uid}/{uuid}.{ext}` (storage RLS allows only the
 * user's own folder) and reports the paths. Files uploaded here and removed before saving are
 * deleted again; files that were already saved are cleaned up by the action on save.
 */
export function ImageUpload({ kind, userId, paths, onChange, max, error, inputId, describedBy }: Props) {
  const t = useTranslations('Listing');
  const tErr = useTranslations('Errors');
  const [busy, setBusy] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fresh = useRef(new Set<string>());
  const latest = useRef(paths);
  useEffect(() => {
    latest.current = paths;
  }, [paths]);
  const errorId = useId();
  const room = max - paths.length;

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploadError(null);
    const picked = [...files].slice(0, Math.max(room, kind === 'icon' ? 1 : 0));
    const limit = MAX_MB[kind] * 1024 * 1024;
    for (const f of picked) {
      if (!TYPES[f.type]) return setUploadError(tErr('uploadType'));
      if (f.size > limit) return setUploadError(tErr('uploadSize', { max: MAX_MB[kind] }));
    }
    const supabase = createBrowserClient();
    setBusy(picked.length);
    const done: string[] = [];
    for (const f of picked) {
      const path = `${userId}/${crypto.randomUUID()}.${TYPES[f.type]}`;
      const { error: upError } = await supabase.storage.from('app-media').upload(path, f, { contentType: f.type });
      setBusy((n) => n - 1);
      if (upError) {
        setUploadError(tErr('uploadFailed'));
        continue;
      }
      fresh.current.add(path);
      done.push(path);
    }
    setBusy(0);
    if (!done.length) return;
    if (kind === 'icon') {
      // Replacing the icon: drop an unsaved previous upload right away.
      discard(latest.current);
      onChange(done.slice(-1));
    } else {
      onChange([...latest.current, ...done].slice(0, max));
    }
  }

  function discard(removed: string[]) {
    const unsaved = removed.filter((p) => fresh.current.has(p));
    if (!unsaved.length) return;
    unsaved.forEach((p) => fresh.current.delete(p));
    void createBrowserClient().storage.from('app-media').remove(unsaved);
  }

  function remove(path: string) {
    discard([path]);
    onChange(latest.current.filter((p) => p !== path));
  }

  const shown = error ?? uploadError ?? undefined;
  const describe = [shown ? errorId : null, describedBy].filter(Boolean).join(' ') || undefined;
  const iconBox = 'size-24 rounded-[22px]';
  const shotBox = 'h-[190px] w-[110px] rounded-md';
  const box = kind === 'icon' ? iconBox : shotBox;
  const canAdd = kind === 'icon' || room > 0;

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-4">
        {paths.map((p, i) => (
          <li key={p} className={`relative flex-none overflow-hidden border border-latte bg-sugar ${box}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- builder media from storage */}
            <img
              src={mediaUrl(p) ?? ''}
              alt={kind === 'icon' ? t('iconAlt') : t('screenshotAlt', { n: i + 1 })}
              className="size-full object-cover"
            />
            {kind === 'screenshot' && (
              <button
                type="button"
                onClick={() => remove(p)}
                aria-label={t('removeScreenshot', { n: i + 1 })}
                className="absolute end-1.5 top-1.5 inline-flex size-11 items-center justify-center rounded-pill border border-latte bg-sugar text-chocolate shadow-lift hover:bg-plum-tint"
              >
                <Icon name="x" size={16} />
              </button>
            )}
          </li>
        ))}
        {Array.from({ length: busy }, (_, i) => (
          <li key={`busy-${i}`} aria-live="polite" className={`flex flex-none items-center justify-center border border-dashed border-latte bg-meringue text-label font-normal text-cocoa ${box}`}>
            {t('uploading')}
          </li>
        ))}
        {canAdd && !busy && (
          <li className="flex-none">
            <label
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 border-2 border-dashed px-2 text-center text-small text-cocoa transition-colors hover:bg-plum-tint has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-plum ${shown ? 'border-raspberry' : 'border-latte'} ${box}`}
            >
              <Icon name="upload" size={24} className="text-plum" />
              <span>{kind === 'icon' ? (paths.length ? t('replaceIcon') : t('uploadIcon')) : t('addScreenshots', { count: room })}</span>
              <input
                id={inputId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple={kind === 'screenshot'}
                aria-invalid={shown ? true : undefined}
                aria-describedby={describe}
                className="sr-only"
                onChange={(e) => {
                  void upload(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </li>
        )}
      </ul>
      {shown && <ErrorText id={errorId}>{shown}</ErrorText>}
    </div>
  );
}
