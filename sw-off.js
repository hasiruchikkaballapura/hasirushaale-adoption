// Hasiru Shaale · EMERGENCY "remove the offline helper" (v9.34)
// Only for an emergency: copy this whole file over sw.js and push. Every phone that has the
// offline helper then removes it and its copies the next time it opens the app with internet,
// and loads the page fresh from the internet. Saves waiting on phones are kept (index.html sends them).
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('hs-offline') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.registration.unregister(); }).then(function () {
    return self.clients.matchAll({ type: 'window' });
  }).then(function (cs) { cs.forEach(function (c) { c.navigate(c.url); }); }));
});
