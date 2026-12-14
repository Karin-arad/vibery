import { createAdminClient } from '@/lib/supabase/admin';
import { isBot } from '@/lib/usage/bots';
import { visitorHash } from '@/lib/usage/visitor';

export const dynamic = 'force-dynamic';

/** The visitor-hash secret, or null in production when it is missing (then nothing is counted). */
function hashSecret(): string | null {
  const secret = process.env.VISITOR_HASH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    // A missing secret must not break the redirect: log it loudly and skip counting.
    console.error('VISITOR_HASH_SECRET is not set; app opens are not being counted');
    return null;
  }
  return 'dev-only-visitor-hash-secret';
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const admin = createAdminClient();

  const { data: app } = await admin
    .from('apps')
    .select('id, app_url')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();
  if (!app) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const userAgent = request.headers.get('user-agent') ?? '';
  const secret = isBot(userAgent) ? null : hashSecret();
  if (secret) {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
    const day = new Date().toISOString().slice(0, 10);
    const { error } = await admin
      .from('app_opens')
      .upsert(
        { app_id: app.id, visitor_hash: visitorHash(ip, userAgent, day, secret), day },
        { onConflict: 'app_id,visitor_hash,day', ignoreDuplicates: true },
      );
    if (error) console.error('app_opens insert failed', error.message);
  }

  return new Response(null, {
    status: 302,
    headers: { Location: app.app_url, 'Cache-Control': 'no-store' },
  });
}
