import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

/** Opens the app through public/sw.js while the server answers with `status` (0: no connection); what the browser gets to see. */
async function start(status: number) {
  const on: Record<string, (e: object) => void> = {};
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: { addEventListener: (n: string, f: never) => { on[n] = f; } }, location: { origin: 'https://x.de' }, URL, setTimeout, Response, Request,
    caches: { open: async () => ({ put: async () => {} }), match: async () => new Response('gespeichert') },
    fetch: async () => { if (!status) throw new TypeError('offline'); return new Response('Server', { status }); },
  });
  let got: Promise<Response> | undefined;
  on.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.de/app/' }, respondWith: (p: Promise<Response>) => { got = p; }, waitUntil: () => {} });
  return (await got!).text();
}
it.each([[200, 'Server'], [0, 'gespeichert'], [503, 'gespeichert'], [404, 'Server']])('Server antwortet %s: %s', async (status, seen) => { expect(await start(status)).toBe(seen); });
