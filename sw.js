// Service worker: serveix primer la memòria cau perquè l'app s'obri sense xarxa.
// Per publicar una actualització cal pujar VERSIO.
const VERSIO = 'v16';
const CACHE = `app-${VERSIO}`;

const FITXERS = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'db.js',
  'vistes/llista.js',
  'vistes/fitxa.js',
  'vistes/formulari.js',
  'vistes/ajustos.js',
  'vistes/mapa.js',
  'vistes/carrega.js',
  'util/dom.js',
  'util/fotos.js',
  'util/geo.js',
  'util/copia.js',
  'util/carregues.js',
  'util/lliscar.js',
  'util/versio.js',
  'manifest.webmanifest',
  'icones/apple-touch-icon.png',
  'icones/icona-192.png',
  'icones/icona-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FITXERS.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claus) => Promise.all(claus.filter((k) => k.startsWith('app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return; // per comprovar la versió publicada, sempre de la xarxa
  e.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(req, { ignoreSearch: true }))
      .then((r) => r || fetch(req)),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'versio') e.ports[0]?.postMessage(VERSIO);
});
