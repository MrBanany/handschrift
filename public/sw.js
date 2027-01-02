// Files under assets/ carry a hash of their content in the name, so a stored one is never outdated: cache first, no waiting.
// The page itself: network first for a new version, but a slow connection only gets PATIENCE ms before the stored page opens.
// One cache per build (vite.config.ts puts a hash of index.html in the name): a new version fills a new cache
// and deletes the old ones, all named handschrift-… (not those of other sites under the same address, and not scan-wartet and blatt-wartet: the files src/scan/ui.ts and src/sheet/ui.ts keep while the AI works; not teilen-wartet, see below), so the cache cannot grow with every deploy (a full cache makes Safari clear IndexedDB too).
const CACHE = 'handschrift-__BUILD__';
const ASSETS = '__ASSETS__'.split(','); // everything in assets/, filled in by vite.config.ts
const PATIENCE = 1500;
// Android's share menu (share_target in manifest.webmanifest) hands over a text or file as a POST. It is put down here for src/handover.ts and
// never goes to the server or into the address. Should that fail, the app opens all the same and says so.
const SHARED = 'teilen-wartet';
const putDown = async (req) => {
  try {
    await caches.delete(SHARED);
    const kept = new Response(await req.blob(), { headers: { 'content-type': req.headers.get('content-type') } });
    await (await caches.open(SHARED)).put(`./${SHARED}`, kept);
  } catch { /* storage full or the file is gone */ }
  return Response.redirect(new URL('./?geteilt', location.href).href, 303);
};
// The page and the files it names (hashed JS/CSS), so the new version works offline right after the update.
const precache = async () => {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'no-cache' });
  if (!page.ok) throw new Error(`page: ${page.status}`);
  const files = [...(await page.clone().text()).matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all([...new Set(files)].map((f) => cache.add(f).catch((e) => { if (f.includes('/assets/')) throw e; }))); // a missing script must stop the update, a missing extra must not
  for (const f of ASSETS) if (!files.includes(f)) await cache.add(f).catch(() => {}); // one at a time, the small ones first: whoever taps meanwhile has the line too
  await cache.put('./', page);
};
// Connection lost on the way: the install fails, the old version with its complete cache stays, and the browser tries again at the next start.
self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('handschrift-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'POST' && e.request.url === new URL('./teilen', location.href).href) { e.respondWith(putDown(e.request)); return; }
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // other origins (e.g. the GoatCounter script gc.zgo.at and its count requests) go straight to the network, never cached
  const page = e.request.mode === 'navigate';
  // ignoreVary: fonts and module scripts are asked for with an Origin header, the stored copy was not; a server that says "Vary: Origin" would otherwise never match
  const stored = () => caches.match(e.request, { ignoreSearch: true, ignoreVary: true });
  // The page is revalidated every time (GitHub Pages would serve a 10-minute-old copy), so a new version shows on the next start.
  const fresh = () => fetch(page ? new Request(e.request.url, { cache: 'no-cache' }) : e.request).then((res) => {
    // the page is stored without its query: a handed-over ?text=… must not pile up in the cache
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(page ? e.request.url.split('?')[0] : e.request, copy)); }
    if (page && res.status >= 500) throw new Error(`page: ${res.status}`); // the server is down for a moment: the stored page opens instead of its error page
    return res;
  });
  if (!page && new URL(e.request.url).pathname.includes('/assets/')) { e.respondWith(stored().then((r) => r || fresh())); return; }
  const net = fresh();
  e.waitUntil(net.catch(() => {})); // the new page is still stored when the old one was shown meanwhile
  const late = page ? new Promise((ok) => setTimeout(ok, PATIENCE)).then(stored).then((r) => r || net) : net;
  e.respondWith(Promise.race([net, late]).catch(() => stored().then((r) => r || caches.match('./'))));
});
