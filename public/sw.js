// Works offline after the first visit. Photos and hashed assets come from cache; the page itself is refreshed.
const CACHE = 'bigos-1'
const PHOTOS = ['2020', '2021', '2022', '2023', '2024', '2025', '2026', '2026-razem'].map((n) => `./photos/${n}.webp`)

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...PHOTOS])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('bigos-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  const store = (res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy))) }
    return res
  }
  e.respondWith(
    request.mode === 'navigate'
      ? fetch(request).then(store).catch(() => caches.match(request).then((r) => r || caches.match('./')))
      : caches.match(request).then((r) => r || fetch(request).then(store)),
  )
})
