/* 자라다 모발일기 서비스워커: 앱 화면은 오프라인에서도 열리고, 데이터(API)는 항상 네트워크로 */
try { importScripts('config.js'); } catch (e) {}
var CACHE = 'jhd-v5';
var SHELL = ['./', './index.html', './config.js', './core.js', './data.js', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './privacy.html'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE && k !== 'jhd-auth'; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // API(Apps Script) 요청은 캐시하지 않음
  e.respondWith(fetch(req).then(function (res) {
    var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); return res;
  }).catch(function () { return caches.match(req).then(function (r) { return r || caches.match('./index.html'); }); }));
});

/* 웹 푸시: 서버는 내용 없이 푸시만 보내고, 여기서 서버에 알림 내용을 물어 표시한다 */
self.addEventListener('push', function (e) { e.waitUntil(showNotices()); });
function showNotices() {
  var cfg = self.APP_CONFIG || {};
  return caches.open('jhd-auth').then(function (c) { return c.match(self.registration.scope + 'auth-token'); })
    .then(function (r) { return r ? r.text() : ''; })
    .then(function (token) {
      if (!token || !cfg.API_URL) return [];
      return fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'getNotices', args: [], token: token }) })
        .then(function (res) { return res.json(); }).then(function (j) { return j.ok ? (j.data || []) : []; });
    })
    .catch(function () { return []; })
    .then(function (list) {
      if (!list.length) list = [{ id: 'jhd', title: '자라다 모발일기', body: '새 소식이 있어요. 앱에서 확인해 주세요.', url: '#/home' }];
      return Promise.all(list.map(function (n) {
        return self.registration.showNotification(n.title, { body: n.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: n.id, data: { url: n.url || '#/home' } });
      }));
    });
}
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = self.registration.scope + 'index.html' + ((e.notification.data && e.notification.data.url) || '#/home');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) if (cs[i].url.indexOf(self.registration.scope) === 0) { cs[i].navigate(url); return cs[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
