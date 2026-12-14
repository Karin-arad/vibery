function randomSuffix(): string {
  let s = '';
  while (s.length < 6) s += Math.random().toString(36).slice(2);
  return s.slice(0, 6);
}

/** ASCII slug; names with no Latin letters/digits (e.g. Hebrew) get `app-<6 base36>`. */
export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `app-${randomSuffix()}`;
}

export async function uniqueSlug(
  name: string,
  exists: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(name);
  if (!(await exists(base))) return base;
  for (let n = 2; n <= 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${base}-${randomSuffix()}`;
}
