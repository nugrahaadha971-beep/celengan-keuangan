// Celengan Kekayaan - service worker (offline)
const V = 'celengan-v52';
const ASSETS = ['./', './index.html', './ai-client.js', './ai-client.js?v=51', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // halaman: ambil versi terbaru dulu; hanya simpan jika berhasil (bukan 404/500),
  // dan jatuh ke salinan tersimpan saat offline atau server mengembalikan error
  if (r.mode === 'navigate') {
    e.respondWith(
      fetch(r).then(res => {
        if (res.ok) {
          const cp = res.clone();
          caches.open(V).then(c => c.put('./index.html', cp));
          return res;
        }
        return caches.match('./index.html').then(m => m || res);
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  // script JS: network-first agar pembaruan kode tidak terjebak cache lama
  if (u.pathname.endsWith('.js')) {
    e.respondWith(
      fetch(r).then(res => {
        if (res.ok) {
          const cp = res.clone();
          caches.open(V).then(c => c.put(r, cp));
          return res;
        }
        return caches.match(r).then(m => m || res);
      }).catch(() => caches.match(r))
    );
    return;
  }
  // berkas lain: cache dulu, lalu jaringan
  e.respondWith(
    caches.match(r).then(m => m || fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); }
      return res;
    }))
  );
});
