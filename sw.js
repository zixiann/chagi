// 자기 offline cache. Bump VERSION whenever you upload new files.
const PREFIX = 'chagi-';
const VERSION = PREFIX + 'v26';
const ASSETS = ['./', './index.html', './app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon-2.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only clears 자기's own old caches, never Pocketbook's.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (/\/cal\/[\w-]+\.ics$/.test(new URL(req.url).pathname)) return e.respondWith(caches.open('calfile').then(c => c.match(req)).then(hit => hit || new Response('', { status: 404 }))); // a calendar file made on this phone
  // Network first so updates arrive. The saved copy is used when offline, or when the signal is too weak to answer in 4 seconds.
  const saved = () => caches.open(VERSION).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? c.match('./index.html') : undefined)));
  const net = fetch(req, { cache: 'no-cache' }).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; });
  const slow = new Promise(done => setTimeout(() => saved().then(hit => { if (hit) done(hit); }), 4000));
  e.respondWith(Promise.race([net, slow]).catch(() => saved().then(hit => hit || Response.error())));
});
