import type { SupabaseClient } from '@supabase/supabase-js';
import type { Locale } from '@/i18n/routing';
import { mediaUrl } from '@/lib/catalog/media';
import { createServerClient } from '@/lib/supabase/server';

export type MyApp = {
  id: string;
  slug: string;
  name: string;
  contentLang: Locale;
  iconUrl: string | null;
  status: 'published' | 'unpublished' | 'hidden';
  opensTotal: number;
  opens30d: number;
  createdAt: string;
};

/**
 * The signed-in user's apps (any status), newest first, with their open counts.
 * Pass `client` to override the cookie-bound server client (tests).
 */
export async function getMyApps(client?: SupabaseClient): Promise<MyApp[]> {
  const db = (client ?? (await createServerClient())) as SupabaseClient;
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return [];
  const userId = auth.user.id;
  const [apps, stats] = await Promise.all([
    db
      .from('apps')
      .select('id, slug, name, content_lang, icon_path, status, created_at')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false }),
    db.rpc('my_app_stats'),
  ]);
  if (apps.error) throw apps.error;
  if (stats.error) throw stats.error;
  const byId = new Map(
    (stats.data as { app_id: string; opens_total: number; opens_30d: number }[]).map((s) => [s.app_id, s]),
  );
  return apps.data.map((a) => ({
    id: a.id,
    slug: a.slug,
    name: a.name,
    contentLang: a.content_lang as Locale,
    iconUrl: mediaUrl(a.icon_path),
    status: a.status as MyApp['status'],
    opensTotal: Number(byId.get(a.id)?.opens_total ?? 0),
    opens30d: Number(byId.get(a.id)?.opens_30d ?? 0),
    createdAt: a.created_at,
  }));
}
