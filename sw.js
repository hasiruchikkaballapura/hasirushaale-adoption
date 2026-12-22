// Hasiru Shaale · offline helper (v9.34 – v9.35)
// Lets the app open without internet: keeps a copy of the page and its own files on the phone.
// The page itself is always asked from the internet first (so a new version arrives at once);
// the phone's copy is used only when there is no answer within a few seconds.
// It is registered by index.html only while OFFLINE_MODE (Settings) is On for the person; when it is
// switched Off, index.html removes it again. Emergency: replace this whole file with sw-off.js.
// On Android it also sends the saves waiting on the phone (IndexedDB 'hs-outbox') when the signal
// returns, even if the app is closed (Background Sync).
var CACHE = 'hs-offline-2';   // v9.35.3: new ToolKit PDF (22 Dec)
var FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './a4-visit-form.pdf', './school-visit-guide.pdf'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () { }); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('hs-offline') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function pageUrl() { return new URL('index.html', self.registration.scope).href; }

self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET') return;                       // saves go straight to the server
  var u = new URL(r.url);
  if (u.origin !== self.location.origin) return;        // Google, maps, the server: not touched
  if (r.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname)) {
    e.respondWith(new Promise(function (resolve) {
      var done = false, fallback = function () {
        caches.match(pageUrl()).then(function (m) { return m || caches.match(new URL('./', self.registration.scope).href); }).then(function (m) {
          if (!done && m) { done = true; resolve(m); }
        });
      };
      var t = setTimeout(fallback, 6000);               // a weak signal: show the phone's copy after 6 s
      fetch(r, { cache: 'no-cache' }).then(function (res) {
        clearTimeout(t);
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(pageUrl(), copy); }); }
        if (!done) { done = true; resolve(res); }
      }, function () {
        clearTimeout(t);
        caches.match(pageUrl()).then(function (m) {
          if (done) return;
          done = true;
          resolve(m || new Response('<p style="font:16px sans-serif;padding:20px">No internet, and this phone has no copy of the app yet. Open the app once with internet.</p>', { headers: { 'Content-Type': 'text/html' } }));
        });
      });
    }));
    return;
  }
  // the app's own files (icons, PDFs): the phone's copy first, refreshed from the internet when possible
  e.respondWith(caches.match(r).then(function (m) {
    var net = fetch(r).then(function (res) {
      if (res && res.ok && FILES.some(function (f) { return u.pathname.endsWith(f.slice(1)); })) { var c2 = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, c2); }); }
      return res;
    });
    return m || net;
  }));
});

// ---- Background Sync (Android Chrome): send the waiting saves while the app is closed ----
function obOpen() {
  return new Promise(function (ok, no) {
    var q = indexedDB.open('hs-outbox', 1);
    q.onupgradeneeded = function () { q.result.createObjectStore('items', { keyPath: 'id' }); };
    q.onsuccess = function () { ok(q.result); };
    q.onerror = function () { no(q.error); };
  });
}
function obStore(db, mode, fn) {
  return new Promise(function (ok, no) {
    var tx = db.transaction('items', mode), q = fn(tx.objectStore('items'));
    tx.oncomplete = function () { ok(q && q.result); };
    tx.onerror = function () { no(tx.error); };
  });
}
function sendWaiting() {
  return obOpen().then(function (db) {
    return obStore(db, 'readonly', function (st) { return st.getAll(); }).then(function (list) {
      list = (list || []).filter(function (x) { return x.state !== 'failed' && x.tok && x.url && x.action !== 'upload'; })   /* v9.35: videos/files: the open app uploads them */.sort(function (a, b) { return a.madeAt - b.madeAt; });
      var i = 0, sent = 0;
      var next = function () {
        var it = list[i++];
        if (!it) return sent;
        var body = Object.assign({}, it.data, { action: it.action, itemId: it.id, madeAt: it.madeAt, token: it.tok });
        return fetch(it.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
          .then(function (res) { return res.text(); })
          .then(function (t) {
            var a = null; try { a = JSON.parse(t); } catch (x) { a = null; }
            if (a && a.ok) { sent++; return obStore(db, 'readwrite', function (st) { st.delete(it.id); }).then(next); }
            if (!a || a.busy || a.needSignIn) throw new Error('later');   // busy, or sign-in needed: the open app handles it
            it.state = 'failed'; it.err = a.error || 'Not saved.';
            return obStore(db, 'readwrite', function (st) { st.put(it); }).then(next);
          });
      };
      return next();
    });
  }).then(function () {
    return self.clients.matchAll().then(function (cs) { cs.forEach(function (c) { c.postMessage({ type: 'hs-outbox' }); }); });
  });
}
self.addEventListener('sync', function (e) {
  if (e.tag === 'hs-outbox') e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (cs) { return cs.length ? null : sendWaiting(); }));   // v9.34.1: the open app sends by itself
});
