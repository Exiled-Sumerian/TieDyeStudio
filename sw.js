/* Tie Dye Studio — offline support.
   The app page is fetched fresh whenever there's a connection (so updates arrive straight away)
   and the saved copy is used when offline. Icons and fonts are kept for offline use.
   Analytics, YouTube and other outside links are left alone. */
const CACHE = 'tds-v1';
const SHELL = ['./', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon-32.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Safari refuses pages a service worker hands back if they were redirected, so store a clean copy
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

// The app page: try the network first (gives up after 4 s), fall back to the saved copy
async function appPage(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))
    ]);
    if (res && res.ok) {
      const good = await clean(res);
      cache.put('./', good.clone());
      return good;
    }
    throw new Error('bad response');
  } catch (err) {
    return (await cache.match('./')) || Response.error();
  }
}

// Icons and other files from this site: saved copy first, otherwise fetch and save
async function siteFile(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && !res.redirected) cache.put(req, res.clone());
  return res;
}

// Google Fonts: use the saved copy straight away and refresh it in the background
async function font(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const update = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || update;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === location.origin) return e.respondWith(appPage(req));
  if (url.origin === location.origin) {
    if (url.pathname.endsWith('/sw.js')) return;
    return e.respondWith(siteFile(req));
  }
  if (FONT_HOSTS.includes(url.hostname)) return e.respondWith(font(req));
  // everything else (analytics, YouTube, store links): not touched
});
