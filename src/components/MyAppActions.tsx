'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { deleteApp, setAppStatus } from '@/lib/listing/actions';
import { Icon } from './Icon';

const small =
  'inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-small no-underline transition-colors disabled:opacity-60';
const neutral = `${small} border-latte bg-sugar text-chocolate hover:bg-plum-tint hover:text-chocolate`;
const danger = `${small} border-raspberry bg-sugar text-raspberry hover:bg-macaron hover:text-raspberry`;

/** Edit, publish/unpublish and a two-step delete for one row of "My apps". */
export function MyAppActions({ id, name, status }: { id: string; name: string; status: 'published' | 'unpublished' | 'hidden' }) {
  const locale = useLocale();
  const t = useTranslations('Me');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: () => Promise<{ ok: true } | { errors: unknown }>) {
    setBusy(true);
    setFailed(false);
    const res = await action();
    setBusy(false);
    if ('errors' in res) return setFailed(true);
    setConfirming(false);
    router.refresh();
  }

  if (confirming) {
    return (
      <div role="group" aria-label={t('delete')} className="flex flex-col items-start gap-2">
        <p dir="auto" className="max-w-[36ch] text-small">{t('confirmDelete', { name })}</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => run(() => deleteApp(id))} className={danger}>
            <Icon name="trash" size={15} />
            {t('deleteYes')}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={neutral} autoFocus>
            {t('cancel')}
          </button>
        </div>
        {failed && <p role="alert" className="text-small text-raspberry">{t('actionFailed')}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        <a href={`/${locale}/me/apps/${id}/edit`} aria-label={t('editNamed', { name })} className={neutral}>
          <Icon name="pencil" size={15} />
          {t('edit')}
        </a>
        {status !== 'hidden' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => setAppStatus(id, status === 'published' ? 'unpublished' : 'published'))}
            className={neutral}
          >
            {status === 'published' ? t('unpublish') : t('publish')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={danger}>
          <Icon name="trash" size={15} />
          {t('delete')}
        </button>
      </div>
      {failed && <p role="alert" className="text-small text-raspberry">{t('actionFailed')}</p>}
    </div>
  );
}
