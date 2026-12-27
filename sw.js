const cacheName = 'stop-shop-v117';
const staticAssets = [
  './',
  './cashier.html',
  './pos-extras.js',
  './pos-tools.js',
  './customer-display.html',
  './index.html',
  './index.js',
  './admin-panel.js',
  './barcode-reader.js',
  './logo.jpg',
  './webcraft.png',
  './webcraft-print.png',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './badge-96.png',
  './push-config.js',
  './push-client.js',
  './track.html',
  './order-status.js',
  './wshish.jpg',
  './sw-update.js'
];

// 1. التثبيت وتخزين الملفات الأساسية
self.addEventListener('install', (e) => {
  e.waitUntil(
    // cache:'reload' = جيب من السيرفر، مش من كاش المتصفح القديم
    caches.open(cacheName).then((cache) => cache.addAll(staticAssets.map((u) => new Request(u, { cache: 'reload' }))))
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
      // no-cache: كل مرة منسأل GitHub إذا في نسخة أجدد (بدل ما المتصفح يخبّي القديمة 10 دقايق)
      e.respondWith(networkFirst(req, true));
    } else {
      e.respondWith(cacheFirst(req));
    }
  } else {
    e.respondWith(networkFirst(req));
  }
});

// 4. 🔔 الإشعارات (بتوصل حتى لو التطبيق مسكّر)
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const opts = {
    body: d.body || '',
    icon: d.icon || './icon-192.png',
    badge: './badge-96.png',
    dir: 'rtl',
    lang: 'ar',
    vibrate: [200, 100, 200],
    data: { url: d.url || './index.html' },
    requireInteraction: !!d.sticky
  };
  if (d.image) opts.image = d.image;
  if (d.tag) { opts.tag = d.tag; opts.renotify = true; }
  e.waitUntil(self.registration.showNotification(d.title || 'Stop & Shop', opts));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const tag = e.notification.tag || '';
  const orderId = tag.indexOf('order-') === 0 ? tag.slice(6) : '';
  const target = orderId ? './index.html?order=' + encodeURIComponent(orderId)
    : ((e.notification.data && e.notification.data.url) || './index.html');
  const url = new URL(target, self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // إشعار طلب للإدارة والموقع مفتوح: منبعتلو يفتح الطلب بلا ما نعيد تحميل الصفحة
      if (orderId) {
        for (const c of list) {
          if (c.url.indexOf(self.registration.scope) === 0 && c.url.indexOf('cashier') === -1 && c.url.indexOf('track.html') === -1 && 'focus' in c) {
            c.postMessage({ type: 'open-order', id: orderId });
            return c.focus();
          }
        }
        return self.clients.openWindow(url);
      }
      // باقي الإشعارات (تتبّع الطلب، عروض...): إذا نفس الصفحة مفتوحة منركّز عليها، وإلا منفتحها
      for (const c of list) {
        if (c.url === url && 'focus' in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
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

async function networkFirst(req, fresh) {
  const cache = await caches.open(cacheName);
  try {
    const networkResponse = await (fresh ? fetch(req, { cache: 'no-cache' }) : fetch(req));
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