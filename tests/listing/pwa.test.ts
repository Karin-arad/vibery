import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { detectPwa } from '@/lib/listing/pwa';

type Route = { status?: number; body?: string; headers?: Record<string, string> };

/** Stubs global fetch with a URL → response table; unknown URLs are 404. */
function serve(routes: Record<string, Route>) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    expect(init?.redirect).toBe('manual');
    const r = routes[url] ?? { status: 404, body: 'not found' };
    return new Response(r.body ?? '', { status: r.status ?? 200, headers: r.headers });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const page = (head: string) => `<!doctype html><html><head>${head}</head><body>hi</body></html>`;
const manifest = JSON.stringify({ name: 'Poet', icons: [{ src: '/icon.png', sizes: '192x192' }] });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('detectPwa', () => {
  it('is true when the page links a manifest with a name and icons', async () => {
    serve({
      'https://poet.example/': { body: page('<link rel="manifest" href="/app.webmanifest">') },
      'https://poet.example/app.webmanifest': { body: manifest },
    });
    expect(await detectPwa('https://poet.example/')).toBe(true);
  });

  it('accepts attributes in any order, extra rel tokens and a relative href', async () => {
    serve({
      'https://poet.example/app/': { body: page(`<LINK href='m.json' crossorigin="use-credentials" rel="preload manifest">`) },
      'https://poet.example/app/m.json': { body: manifest },
    });
    expect(await detectPwa('https://poet.example/app/')).toBe(true);
  });

  it('is false when the page links no manifest', async () => {
    serve({ 'https://poet.example/': { body: page('<link rel="icon" href="/favicon.ico">') } });
    expect(await detectPwa('https://poet.example/')).toBe(false);
  });

  it('is false when the manifest lacks a name or icons', async () => {
    serve({
      'https://a.example/': { body: page('<link rel="manifest" href="/m.json">') },
      'https://a.example/m.json': { body: JSON.stringify({ name: 'A', icons: [] }) },
      'https://b.example/': { body: page('<link rel="manifest" href="/m.json">') },
      'https://b.example/m.json': { body: JSON.stringify({ icons: [{ src: '/i.png' }] }) },
      'https://c.example/': { body: page('<link rel="manifest" href="/m.json">') },
      'https://c.example/m.json': { body: '{not json' },
    });
    expect(await detectPwa('https://a.example/')).toBe(false);
    expect(await detectPwa('https://b.example/')).toBe(false);
    expect(await detectPwa('https://c.example/')).toBe(false);
  });

  it('is false on a non-200 page or manifest', async () => {
    serve({
      'https://down.example/': { status: 500, body: page('<link rel="manifest" href="/m.json">') },
      'https://gone.example/': { body: page('<link rel="manifest" href="/m.json">') },
      'https://gone.example/m.json': { status: 404 },
    });
    expect(await detectPwa('https://down.example/')).toBe(false);
    expect(await detectPwa('https://gone.example/')).toBe(false);
  });

  it('is false after 3 seconds when the site does not answer, and never throws', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      ),
    );
    let settled: boolean | undefined;
    const result = detectPwa('https://slow.example/').then((v) => (settled = v));
    await vi.advanceTimersByTimeAsync(2900);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    await result;
    expect(settled).toBe(false);
  });

  it('is false when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    await expect(detectPwa('https://poet.example/')).resolves.toBe(false);
  });

  it('only fetches https and never follows a redirect to http', async () => {
    const calls = serve({
      'https://poet.example/': { status: 301, headers: { location: 'http://poet.example/' } },
      'http://poet.example/': { body: page('<link rel="manifest" href="/m.json">') },
    });
    expect(await detectPwa('https://poet.example/')).toBe(false);
    expect(calls).toEqual(['https://poet.example/']);

    const none = serve({});
    expect(await detectPwa('http://poet.example/')).toBe(false);
    expect(await detectPwa('not a url')).toBe(false);
    expect(none).toEqual([]);
  });

  it('follows https redirects (a few hops) and resolves the manifest against the final URL', async () => {
    serve({
      'https://poet.example/': { status: 302, headers: { location: '/app/' } },
      'https://poet.example/app/': { body: page('<link rel="manifest" href="m.json">') },
      'https://poet.example/app/m.json': { body: manifest },
    });
    expect(await detectPwa('https://poet.example/')).toBe(true);
  });

  it('refuses an http manifest link', async () => {
    const calls = serve({
      'https://poet.example/': { body: page('<link rel="manifest" href="http://poet.example/m.json">') },
      'http://poet.example/m.json': { body: manifest },
    });
    expect(await detectPwa('https://poet.example/')).toBe(false);
    expect(calls).toEqual(['https://poet.example/']);
  });

  it('does not fetch local or private addresses', async () => {
    const calls = serve({});
    for (const url of ['https://localhost/', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://192.168.1.1/', 'https://[::1]/', 'https://169.254.169.254/']) {
      expect(await detectPwa(url)).toBe(false);
    }
    expect(calls).toEqual([]);
  });

  it('stops reading a page past the size cap', async () => {
    const huge = page('') + ' '.repeat(3_000_000) + '<link rel="manifest" href="/m.json">';
    serve({
      'https://big.example/': { body: huge },
      'https://big.example/m.json': { body: manifest },
    });
    expect(await detectPwa('https://big.example/')).toBe(false);
  });
});
