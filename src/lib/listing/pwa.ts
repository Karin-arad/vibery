import 'server-only';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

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
  // "localhost." is the same host as "localhost": check the name without trailing dots.
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return null;
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return null;
  if (!host.includes('.') || /(^|\.)(localhost|local|internal|home\.arpa)$/.test(host)) return null;
  return url;
}

function blockedV4(b: number[]): boolean {
  const [a, c] = b;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && c >= 64 && c <= 127) ||
    (a === 169 && c === 254) ||
    (a === 172 && c >= 16 && c <= 31) ||
    (a === 192 && c === 168) ||
    a >= 224 // multicast, reserved and broadcast
  );
}

/** Expands an IPv6 address to its 16 bytes (an embedded dotted IPv4 tail is supported). */
function v6Bytes(addr: string): number[] | null {
  let a = addr.split('%')[0].toLowerCase();
  const tail = a.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const n = tail.slice(1).map(Number);
    a = a.slice(0, tail.index) + ((n[0] << 8) | n[1]).toString(16) + ':' + ((n[2] << 8) | n[3]).toString(16);
  }
  const halves = a.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string) => (part ? part.split(':') : []);
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...rest].map((g) => parseInt(g, 16));
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups.flatMap((g) => [g >> 8, g & 255]);
}

/** True when the address is anything but a public unicast address (unparseable counts as blocked). */
function isBlockedAddress(address: string): boolean {
  const kind = isIP(address.split('%')[0]);
  if (kind === 4) return blockedV4(address.split('.').map(Number));
  if (kind !== 6) return true;
  const b = v6Bytes(address);
  if (!b) return true;
  if (b.slice(0, 10).every((x) => x === 0) && (b.slice(10, 12).every((x) => x === 255) || b.slice(10, 12).every((x) => x === 0))) {
    // ::/96 (unspecified, loopback, IPv4-compatible) is always blocked; IPv4-mapped is judged by its IPv4.
    return b.slice(10, 12).every((x) => x === 0) ? true : blockedV4(b.slice(12));
  }
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && b.slice(4, 12).every((x) => x === 0)) return blockedV4(b.slice(12)); // NAT64
  return (b[0] & 0xfe) === 0xfc || (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) || b[0] === 0xff;
}

/** Rejects when the abort signal fires first, so DNS counts against the overall timeout. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** True when every address the host resolves to is public. */
async function resolvesPublic(host: string, signal: AbortSignal): Promise<boolean> {
  const name = host.toLowerCase().replace(/\.+$/, '');
  const addresses = await abortable(lookup(name, { all: true }), signal);
  return addresses.length > 0 && addresses.every((a) => !isBlockedAddress(a.address));
}

/** GET over https only, following at most a few https redirects by hand. */
async function get(start: URL, signal: AbortSignal): Promise<{ res: Response; url: URL } | null> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await resolvesPublic(url.hostname, signal))) return null;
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
