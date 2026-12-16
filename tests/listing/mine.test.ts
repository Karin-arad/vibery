import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, anonClient, appRow, signInAs, uniqueEmail } from '../helpers/db';
import { getMyApps } from '@/lib/listing/mine';

vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));

const admin = adminClient();
let owner: SupabaseClient & { userId: string };
let other: SupabaseClient & { userId: string };
let published: string;
let draft: string;

function day(offset: number) {
  return new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321');
  owner = await signInAs(uniqueEmail('mine-owner'));
  other = await signInAs(uniqueEmail('mine-other'));
  // Bulk inserts send the union of columns, so every row names the same ones.
  const { data, error } = await admin
    .from('apps')
    .insert([
      appRow(owner.userId, { status: 'published', created_at: new Date(Date.now() - 86_400_000).toISOString() }),
      appRow(owner.userId, { status: 'unpublished', created_at: new Date().toISOString() }),
      appRow(other.userId, { status: 'published', created_at: new Date().toISOString() }),
    ])
    .select('id, owner_id, status');
  expect(error).toBeNull();
  published = data!.find((a) => a.owner_id === owner.userId && a.status === 'published')!.id;
  draft = data!.find((a) => a.status === 'unpublished')!.id;
  const opens = [
    ...Array.from({ length: 12 }, () => ({ app_id: published, visitor_hash: randomUUID(), day: day(0) })),
    ...Array.from({ length: 3 }, () => ({ app_id: published, visitor_hash: randomUUID(), day: day(45) })),
    { app_id: draft, visitor_hash: randomUUID(), day: day(1) },
  ];
  expect((await admin.from('app_opens').insert(opens)).error).toBeNull();
});

afterAll(async () => {
  await admin.auth.admin.deleteUser(owner.userId);
  await admin.auth.admin.deleteUser(other.userId);
  vi.unstubAllEnvs();
});

describe('getMyApps', () => {
  it('lists only the owner’s apps, any status, newest first, with total and 30-day opens', async () => {
    const apps = await getMyApps(owner);
    expect(apps.map((a) => [a.id, a.status, a.opensTotal, a.opens30d])).toEqual([
      [draft, 'unpublished', 1, 1],
      [published, 'published', 15, 12],
    ]);
  });

  it('never shows another user’s apps or stats', async () => {
    expect((await getMyApps(other)).map((a) => a.id)).toEqual([expect.any(String)]);
    expect((await getMyApps(other)).map((a) => a.id)).not.toContain(published);
    expect(await getMyApps(anonClient())).toEqual([]);
    const { data } = await other.rpc('my_app_stats');
    expect((data as { app_id: string }[]).map((s) => s.app_id)).not.toContain(published);
  });

  it('is not callable signed out', async () => {
    const { error } = await anonClient().rpc('my_app_stats');
    expect(error).not.toBeNull();
  });
});
