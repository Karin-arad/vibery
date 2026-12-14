'use client';

import { useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/browser';

export function SignInButton({ label, next }: { label: string; next: string }) {
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    const supabase = createBrowserClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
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
      className="rounded-full border-2 border-black bg-white px-6 py-3 font-semibold disabled:opacity-60"
    >
      {label}
    </button>
  );
}
