const cacheName = 'stop-shop-v33';
const staticAssets = [
  './',
  './cashier.html',
  './index.html',
  './index.js',
  './logo.jpg',
  './wshish.jpg'
];

// 1. التثبيت وتخزين الملفات الأساسية
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(staticAssets))
  );
  self.skipWaiting();
});

// 2. تنظيف الكاش القديم عند التحديث
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== cacheName)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// 3. جلب البيانات بأمان
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (
    req.method !== 'GET' ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('googleapis.com')
  ) {
    return;
  }

  const isHtmlOrScript =
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js');

  if (url.origin === self.location.origin) {
    if (isHtmlOrScript) {
      e.respondWith(networkFirst(req));
    } else {
      e.respondWith(cacheFirst(req));
    }
  } else {
    e.respondWith(networkFirst(req));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(req);
  if (cachedResponse) {
    return cachedResponse;
  }

  try {
    const networkResponse = await fetch(req);
    if (networkResponse && networkResponse.ok) {
      cache.put(req, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable'
    });
  }
}

async function networkFirst(req) {
  const cache = await caches.open(cacheName);
  try {
    const networkResponse = await fetch(req);
    if (networkResponse && networkResponse.ok) {
      cache.put(req, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    const cachedResponse = await cache.match(req);
    return (
      cachedResponse ||
      new Response('Offline', {
        status: 503,
        statusText: 'Service Unavailable'
      })
    );
  }
}