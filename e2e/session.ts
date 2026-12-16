import { randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import type { BrowserContext } from '@playwright/test';
import { adminClient } from '../tests/helpers/db';

/**
 * e2e can't use Google, so a test user signs in with email + password here, in the test process,
 * and the resulting @supabase/ssr auth cookies are put into the browser context. The app has no
 * test-only route or flag for this: nothing ships that could be switched on in production.
 */
export async function createTestUser(fullName: string) {
  const email = `e2e-submit-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

export async function signIn(context: BrowserContext, user: { email: string; password: string }, baseURL: string) {
  const jar = new Map<string, string>();
  const supabase = createServerClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  await new Promise((r) => setTimeout(r, 0)); // cookie writes run on the auth-state event
  if (!jar.size) throw new Error('sign-in produced no auth cookies');
  const { hostname } = new URL(baseURL);
  // Not httpOnly: the browser Supabase client reads the session too (uploads go straight to storage).
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, domain: hostname, path: '/', sameSite: 'Lax' as const })));
}

/** Deletes everything the user uploaded and the user (cascades to profile and apps). */
export async function deleteTestUser(id: string) {
  const admin = adminClient();
  const { data } = await admin.storage.from('app-media').list(id, { limit: 1000 });
  const paths = (data ?? []).map((f) => `${id}/${f.name}`);
  if (paths.length) await admin.storage.from('app-media').remove(paths);
  await admin.auth.admin.deleteUser(id);
}
