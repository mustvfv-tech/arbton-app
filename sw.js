/* ARBTON service worker — كاش محلي للأصول الثابتة المرقّمة بالإصدار (?v=)
   - الأصول المرقّمة: من الكاش أولًا (هي ثابتة بحكم الترقيم، والتحديث بييجي برقم جديد)
   - index.html و config.js: من الشبكة أولًا (هم اللي بيحملوا أرقام الإصدارات)
   - أي طلب برّه دومين التطبيق (APIs والداتا): ملناش دعوة بيه خالص */
var CACHE = 'arbton-static-v112';

self.addEventListener('install', function (e) {
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // APIs والداتا برّه نطاقنا
  if (url.pathname.indexOf('/d/') === 0) return; // الداتا عبر Vercel: من الشبكة دايمًا

  if (/[?&]v=/.test(url.search)) {
    // أصل مرقّم: كاش أولًا، ولو مش موجود هاته من الشبكة وخزّنه
    e.respondWith(
      caches.match(req, { ignoreSearch: false }).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  // الباقي (index/config/تنقّل): شبكة أولًا، والكاش احتياطي لو مفيش نت
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && (url.pathname.endsWith('/') || url.pathname.endsWith('index.html'))) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }); })
  );
});
