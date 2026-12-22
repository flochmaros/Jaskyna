// Jaskyňa: offline režim. Pri každej zmene súborov zvýš verziu tu aj v ?v= pri skriptoch v index.html,
// inak prehliadač môže 10 minút miešať staré a nové súbory.
const VERZIA = 'jaskyna-v19';
const JADRO = ['./', './index.html', './manifest.json', './icons/icon.svg',
  './seria.js', './bat.js', './fx.js', './stats.js', './zdravie.js', './audio.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERZIA).then(c => c.addAll(JADRO.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x !== VERZIA).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});

const PISMA = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin === location.origin) {
    // vlastné súbory: najprv sieť, aby sa nová verzia prejavila hneď; bez internetu z cache
    e.respondWith(fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERZIA).then(c => c.put(r, copy)); }
      return res;
    }).catch(() => caches.match(r, { ignoreSearch: true })
      .then(z => z || (r.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
    return;
  }
  if (PISMA.test(r.url)) {
    e.respondWith(caches.match(r).then(z => z || fetch(r).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERZIA).then(c => c.put(r, copy)); }
      return res;
    })));
  }
});

// Upozornenia. iPhone vyžaduje, aby každý push niečo zobrazil, preto má aj pokazená správa náhradu.
self.addEventListener('push', e => {
  let m = {};
  try { m = (e.data && e.data.json()) || {}; } catch (_) {}
  const jobs = [self.registration.showNotification(String(m.title || 'Jaskyňa'), {
    body: String(m.body || 'Ušiak sa hlási.'), tag: String(m.tag || 'jaskyna'), lang: 'sk',
    icon: './icons/icon-192.png', data: { url: String(m.url || './') } })];
  if (navigator.setAppBadge && Number.isInteger(m.badge) && m.badge >= 0)
    jobs.push(navigator.setAppBadge(m.badge).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const doma = self.registration.scope;
  let url = new URL((e.notification.data && e.notification.data.url) || './', doma).href;
  if (!url.startsWith(doma)) url = doma;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(w => {
    const okno = w.find(c => c.url.startsWith(doma));
    if (!okno) return self.clients.openWindow(url);
    okno.postMessage({ typ: 'otvor', url });
    return okno.focus();
  }));
});

// Kľúč k serveru tu nie je, nové prihlásenie preto serveru nahlási appka (pri správe alebo ďalšom otvorení).
self.addEventListener('pushsubscriptionchange', e => {
  const o = e.oldSubscription && e.oldSubscription.options;
  e.waitUntil((o && o.applicationServerKey && !e.newSubscription
    ? self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: o.applicationServerKey }).catch(() => {})
    : Promise.resolve())
    .then(() => self.clients.matchAll({ type: 'window' }))
    .then(w => w.forEach(c => c.postMessage({ typ: 'push-zmena' }))));
});
