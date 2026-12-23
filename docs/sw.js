/* BJK Spor — Service Worker (bjk-spor-v1)
   - Uygulama kabuğu: cache-first + arka planda stale-while-revalidate
   - Veri (docs/data/*.json): network-first, captive-portal HTML korumalı
   - Görseller (docs/img/*): cache-first
   - Harici istekler (ESPN live vb.): önbelleğe alma, doğrudan ağa bırak */
'use strict';

const CACHE_NAME = 'bjk-spor-v1';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './player-names.js',
  './manifest.json',
  './img/pwa/icon-192.png',
  './img/pwa/icon-512.png',
  './img/pwa/apple-touch-icon.png',
];

function isJsonResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json') || ct.includes('+json');
}

function isCaptiveHtml(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.allSettled(APP_SHELL.map(u => cache.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Harici istekleri (ESPN canlı vb.) önbelleğe alma, doğrudan ağa bırak
  if (url.origin !== self.location.origin) return;

  const p = url.pathname;

  // 1. Veri dosyaları (data/*.json): network-first, captive-portal HTML korumalı
  if (/\/data\/[^/]+\.json$/i.test(p)) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok && !isCaptiveHtml(res) && isJsonResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then(hit => {
            if (hit) return hit;
            return new Response(
              JSON.stringify({ error: 'offline', message: 'Çevrimdışı mod: önbellekte veri yok.' }),
              { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
            );
          })
        )
    );
    return;
  }

  // 2. Görseller (img/*): cache-first
  if (/\/img\//i.test(p)) {
    event.respondWith(
      caches.match(req).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res && res.ok && !isCaptiveHtml(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => new Response('', { status: 503 }));
      })
    );
    return;
  }

  // 3. Uygulama kabuğu: cache-first + arka planda stale-while-revalidate
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit || caches.match('./index.html'));
      return hit || net;
    })
  );
});
