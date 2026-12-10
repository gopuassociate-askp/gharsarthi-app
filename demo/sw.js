// SadaSneha service worker: lets the app open from the home screen, even on
// a weak network. The family's last status is kept by the page itself.
const CACHE = 'sadasneha-demo-v203';
const SHELL = ['./', './index.html', './manifest.json', './sneha.jpg', './icon-192.png', './icon-512.png'];
// Sneha's and Sakhi's faces, kept on the phone from the start (founder, 9 Dec 2026: "pictures appeared very late, talk began first")
const FACES = ['./sakhi.jpg', './face/base.jpg', './face/blink.png', './face/mouth.png', './face/face.json', './face/mood/sneha-calm.jpg', './face/mood/sneha-happy.jpg', './face/mood/sneha-caring.jpg', './face/mood/sakhi-calm.jpg', './face/mood/sakhi-happy.jpg', './face/mood/sakhi-caring.jpg', './face/lips/sneha/aa.webp', './face/lips/sneha/base.jpg', './face/lips/sneha/blink.webp', './face/lips/sneha/brows.webp', './face/lips/sneha/e.webp', './face/lips/sneha/ee.webp', './face/lips/sneha/m.webp', './face/lips/sneha/o.webp', './face/lips/sneha/oo.webp', './face/lips/sneha/slight.webp', './face/lips/sakhi/aa.webp', './face/lips/sakhi/ah.webp', './face/lips/sakhi/base.jpg', './face/lips/sakhi/blink.webp', './face/lips/sakhi/brows.webp', './face/lips/sakhi/e.webp', './face/lips/sakhi/ee.webp', './face/lips/sakhi/eh.webp', './face/lips/sakhi/fv.webp', './face/lips/sakhi/lt.webp', './face/lips/sakhi/m.webp', './face/lips/sakhi/o.webp', './face/lips/sakhi/oo.webp', './face/lips/sakhi/rest.webp', './face/lips/sakhi/slight.webp'];
// pictures and recorded voices: from the phone at once, refreshed quietly from the internet for next time
const MEDIA = /\/(face|video\/intro|voice)\/|\.(jpg|jpeg|png|webp|mp3)$/;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).then(() => Promise.all(FACES.map((u) => c.add(u).catch(() => {}))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith('sadasneha-demo-')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.headers.has('range')) return;   // videos stream in parts: straight from the network
  if (MEDIA.test(new URL(e.request.url).pathname)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => {
      const fresh = fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; });
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fresh;
    })));
    return;
  }
  // opening the app (founder, 9 Dec 2026: "it took 5 to 7 minutes to open" on a weak network): wait for the internet at most
  // 4 seconds; then open the copy saved on the phone, and let the new one arrive quietly for next time. With nothing saved yet
  // (the very first open) there is no choice but to wait for the internet.
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const net = fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; });
      e.waitUntil(net.catch(() => {}));
      const saved = (await c.match(e.request, { ignoreSearch: true })) || (await c.match('./')) || (await c.match('./index.html'));
      if (!saved) return net;
      return Promise.race([net.then((r) => (r.ok ? r : saved), () => saved), new Promise((ok) => setTimeout(() => ok(saved), 4000))]);
    }));
    return;
  }
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('./'))));
});
// Phone notifications (a family call, even when the app is closed): show it, and open the app when tapped
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: e.data ? e.data.text() : 'सदा स्नेहा' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'सदा स्नेहा', {
    body: d.body || '', tag: d.tag || 'sadasneha', renotify: true, requireInteraction: /^call-/.test(d.tag || ''),
    icon: './icon-192.png', badge: './icon-192.png', vibrate: [600, 300, 600, 300, 600, 300, 600], silent: false, data: { url: d.url || './' },
    // a call: "उठाएँ" opens the app straight to the ringing screen
    actions: /^call-/.test(d.tag || '') ? [{ action: 'answer', title: '📞 उठाएँ / Answer' }, { action: 'later', title: 'बाद में / Later' }] : [] }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  if (e.action === 'later') return;
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
