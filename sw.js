// يفتح النموذج دون إنترنت بعد أول زيارة: الشبكة أولًا، ثم النسخة المحفوظة.
const CACHE = 'villa-inspection';
const FILES = ['./', 'style.css', 'app.js', 'prompt.js', 'report.js', 'manifest.json', 'vendor/pdf-lib.min.js', 'vendor/bidi.min.js', 'vendor/hb.js', 'vendor/hbjs.js', 'vendor/hb.wasm', 'fonts/alexandria-200.ttf', 'fonts/alexandria-300.ttf', 'fonts/plex-400.ttf', 'fonts/plex-600.ttf', 'img/cover.jpg', 'img/band.jpg', 'img/strip.jpg', 'img/icon.png'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || /\/(api\/|hisab)/.test(e.request.url)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok && !r.headers.get('x-login')) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(r, 3000, hit))]);
  })());
});
