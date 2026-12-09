// Service worker: deixa o app abrir offline e recebe as notificações push.
const CACHE = 'radar-v10';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icons/app/icon-192.png', 'icons/app/badge-96.png', 'icons/favicon/favicon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Rede primeiro (dados sempre frescos); cache só quando estiver sem internet.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request.url.split('?')[0], copy));
        return res;
      })
      .catch(() => caches.match(e.request.url.split('?')[0])),
  );
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data?.json() ?? {}; } catch { data = { title: 'Radar de Preços', body: e.data?.text() }; }
  e.waitUntil(withTarget(data).then((title) =>
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: 'icons/app/icon-192.png',
      badge: 'icons/app/badge-96.png',
      data: { url: data.url || './' },
      tag: data.tag,
    })),
  );
});

// O alvo é escolhido no painel e fica salvo só neste aparelho (Cache Storage 'radar-prefs').
// Se o preço do aviso estiver abaixo dele, o título ganha o destaque 🎯.
async function withTarget(data) {
  const title = data.title || 'Radar de Preços';
  try {
    if (!data.productId || !(data.price > 0) || title.startsWith('🎯')) return title;
    const res = await (await caches.open('radar-prefs')).match('./prefs/targets.json');
    const target = Number((res ? await res.json() : {})[data.productId]) || 0;
    return target > 0 && data.price <= target ? `🎯 Abaixo do seu alvo · ${title}` : title;
  } catch { return title; }
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil(self.clients.openWindow(url));
});
