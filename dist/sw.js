const cacheName = 'robot-sumo-offline-v15';
const files = [
  './index.html', './style.css', './model.js', './match.js', './tournament.js', './store.js',
  './workbook.js', './app.js', './live.js', './offline.js', './orbit.webp',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'
];
const assets = new Set(files.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(file =>
    new Request(new URL(file, self.registration.scope), { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('robot-sumo-offline-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const navigation = event.request.mode === 'navigate' &&
    [self.registration.scope, new URL('index.html', self.registration.scope).href].includes(event.request.url);
  if (!navigation && !assets.has(event.request.url)) return;
  const target = navigation ? new URL('index.html', self.registration.scope).href : event.request;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(target)) || fetch(event.request)));
});
