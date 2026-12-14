import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// seed.sql only runs on a local `supabase db reset`; production gets its categories from a
// migration. The live table is checked in rls.test.ts ("categories seed").
const dir = path.resolve(__dirname, '../../supabase');
const SLUGS = ['productivity', 'writing', 'ai', 'education', 'design', 'games', 'health', 'developer-tools', 'finance', 'other'];

describe('categories migration', () => {
  it('a migration upserts all 10 categories with en and he labels and sort', () => {
    const files = readdirSync(path.join(dir, 'migrations')).filter((f) => f.endsWith('.sql'));
    const sql = files.map((f) => readFileSync(path.join(dir, 'migrations', f), 'utf8')).find((s) => /insert into public\.categories/i.test(s));
    expect(sql).toBeDefined();
    const block = sql!.slice(sql!.search(/insert into public\.categories/i));
    expect(block).toMatch(/on conflict \(slug\) do update/i);
    const rows = [...block.matchAll(/\(\s*'([a-z-]+)',\s*'[^']+',\s*'([^']+)',\s*(\d+)\s*\)/g)].map((m) => ({ slug: m[1], he: m[2], sort: Number(m[3]) }));
    expect(rows.map((r) => r.slug)).toEqual(SLUGS);
    expect(rows.map((r) => r.sort)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    for (const r of rows) expect(r.he).toMatch(/[֐-׿]/);
  });

  it('seed.sql does not duplicate them', () => {
    expect(readFileSync(path.join(dir, 'seed.sql'), 'utf8')).not.toMatch(/insert into public\.categories/i);
  });
});
