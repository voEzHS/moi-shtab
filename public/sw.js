// Оболочка открывается сразу и без сети, свежая версия подтягивается в фоне. Данные (/api) сюда не попадают.
const C = 'shtab-__BUILD__';
const SHELL = ['/app/', '/app.css', '/app.js', '/core.js', '/demo.js', '/img/day.jpg', '/img/dusk.jpg', '/img/night.jpg', '/img/peak.jpg', '/coach.js', '/garmin.js', '/net.js', '/pass.js', '/metrics.js', '/answers.js', '/backup.js', '/vendor/libcurl.mjs', '/vendor/libcurl.wasm', '/manifest.webmanifest', '/icons/apple-180.png', '/icons/icon-192.png', ...['golos-text-cyrillic-400', 'golos-text-latin-400', 'golos-text-cyrillic-600', 'golos-text-latin-600', 'geologica-cyrillic-300', 'geologica-latin-300', 'geologica-cyrillic-500', 'geologica-latin-500'].map(f => `/fonts/${f}-normal.woff2`)];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|tunnel|dev-garmin)\//.test(u.pathname) || ['/healthz', '/reminder.ics'].includes(u.pathname)) return;
  if (e.request.mode === 'navigate' && !u.pathname.startsWith('/app/')) return e.respondWith(Response.redirect('/app/')); // иконка должна ставиться только с адреса приложения
  e.respondWith(caches.open(C).then(c => c.match(e.request.mode === 'navigate' ? '/app/' : e.request).then(r => r || fetch(e.request))));
});
