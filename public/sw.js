// Files under assets/ carry a hash of their content in the name, so a stored one is never outdated: cache first, no waiting.
// The page itself: network first for a new version, but a slow connection only gets PATIENCE ms before the stored page opens.
// One cache per build (vite.config.ts puts a hash of index.html in the name): a new version fills a new cache
// and deletes the old ones, so the cache cannot grow with every deploy (a full cache makes Safari clear IndexedDB too).
const CACHE = 'handschrift-__BUILD__';
const ASSETS = '__ASSETS__'.split(','); // everything in assets/, filled in by vite.config.ts
const PATIENCE = 1500;
// The page and the files it names (hashed JS/CSS), so the new version works offline right after the update.
const precache = async () => {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'no-cache' });
  const files = [...(await page.clone().text()).matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  await cache.put('./', page);
  await Promise.all([...new Set([...files, ...ASSETS])].map((f) => cache.add(f).catch(() => {}))); // a missing file must not stop the update
};
self.addEventListener('install', (e) => e.waitUntil(precache().catch(() => {}).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // other origins (e.g. the GoatCounter script gc.zgo.at and its count requests) go straight to the network, never cached
  const page = e.request.mode === 'navigate';
  // ignoreVary: fonts and module scripts are asked for with an Origin header, the stored copy was not; a server that says "Vary: Origin" would otherwise never match
  const stored = () => caches.match(e.request, { ignoreSearch: true, ignoreVary: true });
  // The page is revalidated every time (GitHub Pages would serve a 10-minute-old copy), so a new version shows on the next start.
  const fresh = () => fetch(page ? new Request(e.request.url, { cache: 'no-cache' }) : e.request).then((res) => {
    // the page is stored without its query: a handed-over ?text=… must not pile up in the cache
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(page ? e.request.url.split('?')[0] : e.request, copy)); }
    return res;
  });
  if (!page && new URL(e.request.url).pathname.includes('/assets/')) { e.respondWith(stored().then((r) => r || fresh())); return; }
  const net = fresh();
  e.waitUntil(net.catch(() => {})); // the new page is still stored when the old one was shown meanwhile
  const late = page ? new Promise((ok) => setTimeout(ok, PATIENCE)).then(stored).then((r) => r || net) : net;
  e.respondWith(Promise.race([net, late]).catch(() => stored().then((r) => r || caches.match('./'))));
});
