import 'server-only';

const TIMEOUT_MS = 3000;
const MAX_REDIRECTS = 3;
const MAX_PAGE_BYTES = 1_000_000;
const MAX_MANIFEST_BYTES = 256_000;

/** Only public https hosts: no IP literals, localhost or internal names (the server fetches these). */
function fetchableUrl(raw: string, base?: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return null;
  if (!host.includes('.') || /(^|\.)(localhost|local|internal|home\.arpa)$/.test(host)) return null;
  return url;
}

/** GET over https only, following at most a few https redirects by hand. */
async function get(start: URL, signal: AbortSignal): Promise<{ res: Response; url: URL } | null> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url.toString(), {
      redirect: 'manual',
      signal,
      headers: { accept: 'text/html,application/manifest+json,application/json;q=0.9,*/*;q=0.5' },
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const next = res.headers.get('location');
      const nextUrl = next ? fetchableUrl(next, url.toString()) : null;
      if (!nextUrl) return null;
      url = nextUrl;
      continue;
    }
    return res.status === 200 ? { res, url } : null;
  }
  return null;
}

/** Reads at most `max` bytes of the body as text; null when the body is larger. */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function manifestHref(html: string): string | null {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) =>
      tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((v) => v !== undefined);
    const rel = attr('rel');
    const href = attr('href');
    if (rel && href && rel.toLowerCase().split(/\s+/).includes('manifest')) return href.trim();
  }
  return null;
}

function isInstallableManifest(text: string): boolean {
  try {
    const m = JSON.parse(text) as { name?: unknown; short_name?: unknown; icons?: unknown };
    const name = typeof m.name === 'string' && m.name.trim() ? m.name : typeof m.short_name === 'string' ? m.short_name.trim() : '';
    return Boolean(name) && Array.isArray(m.icons) && m.icons.length > 0;
  } catch {
    return false;
  }
}

/**
 * Whether the app's page links a web app manifest with a name and icons. Fetches https only,
 * gives up after 3 seconds, caps what it reads, and never throws (a failed check is `false`).
 */
export async function detectPwa(appUrl: string): Promise<boolean> {
  const start = fetchableUrl(appUrl);
  if (!start) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const page = await get(start, controller.signal);
    if (!page) return false;
    const html = await readCapped(page.res, MAX_PAGE_BYTES);
    const href = html && manifestHref(html);
    const manifestUrl = href ? fetchableUrl(href, page.url.toString()) : null;
    if (!manifestUrl) return false;
    const manifest = await get(manifestUrl, controller.signal);
    if (!manifest) return false;
    const text = await readCapped(manifest.res, MAX_MANIFEST_BYTES);
    return text !== null && isInstallableManifest(text);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
