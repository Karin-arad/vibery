'use client';

import { useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/browser';
import { buttonPrimary } from './ui';

export function SignInButton({ label, next, locale }: { label: string; next: string; locale: string }) {
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    const supabase = createBrowserClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}&locale=${locale}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) setPending(false);
  }

  return (
    <button
      type="button"
      onClick={signIn}
      disabled={pending}
      className={`${buttonPrimary} w-full disabled:cursor-wait disabled:opacity-60`}
    >
      {label}
    </button>
  );
}
