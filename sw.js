/* One Last Rep offline support.
   The app page: try the network first (so updates arrive), fall back to the saved copy when there's no signal.
   Icons, fonts and other files: use the saved copy, fetch and save it the first time. Videos are left alone. */
const C = 'olr-offline-v1';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'manifest.webmanifest']).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const savePage = res => { if (res && res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put('./', cp)); } return res; };
const savedPage = () => caches.match('./');

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const same = u.origin === self.location.origin;
  if (same && /\.mp4$/i.test(u.pathname)) return;

  /* the app's own update check: always the network, and keep what it finds as the saved copy */
  if (same && u.searchParams.has('check')) {
    e.respondWith(fetch(r).then(savePage));
    return;
  }

  /* the app page itself: network first, but don't wait long on a weak gym signal */
  if (r.mode === 'navigate' || (same && (u.pathname.endsWith('/') || u.pathname.endsWith('.html')))) {
    e.respondWith(new Promise(resolve => {
      let done = false;
      const fallback = () => savedPage().then(m => { if (m && !done) { done = true; resolve(m); } return m; });
      const timer = setTimeout(fallback, 800);
      fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
        clearTimeout(timer); savePage(res);
        if (!done) { done = true; resolve(res); }
      }).catch(() => {
        clearTimeout(timer);
        fallback().then(m => { if (!done) { done = true; resolve(m || Response.error()); } });
      });
    }));
    return;
  }

  /* icons, manifest, fonts */
  if (same || /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); }
      return res;
    })));
  }
});
