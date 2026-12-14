import { createAdminClient } from '@/lib/supabase/admin';
import { isBot } from '@/lib/usage/bots';
import { visitorHash } from '@/lib/usage/visitor';

export const dynamic = 'force-dynamic';

function hashSecret(): string {
  const secret = process.env.VISITOR_HASH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') throw new Error('VISITOR_HASH_SECRET is not set');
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
  if (!isBot(userAgent)) {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
    const day = new Date().toISOString().slice(0, 10);
    const { error } = await admin
      .from('app_opens')
      .upsert(
        { app_id: app.id, visitor_hash: visitorHash(ip, userAgent, day, hashSecret()), day },
        { onConflict: 'app_id,visitor_hash,day', ignoreDuplicates: true },
      );
    if (error) console.error('app_opens insert failed', error.message);
  }

  return new Response(null, {
    status: 302,
    headers: { Location: app.app_url, 'Cache-Control': 'no-store' },
  });
}
