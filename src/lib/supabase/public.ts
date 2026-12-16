import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/db/types';

/** Anon client with no session, for public data outside a request (sitemap, OG images). */
export function createPublicClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
