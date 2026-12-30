// Lets ShuffleNook open without a connection. Built by integrations/offline.mjs.
// Pages come from the network first, so an online player always gets the latest version.
const VERSION = '__VERSION__';
const FILES = '__FILES__';
const CORE = `core-${VERSION}`, PAGES = 'pages';
const WAIT = 4000; // ms to wait on a slow network before using the saved page

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CORE)
    .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CORE && k !== PAGES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') event.respondWith(page(event, url));
  else if (FILES.includes(url.pathname)) event.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(request)));
  else if (url.pathname.startsWith('/images/')) event.respondWith(fetch(request).then((r) => keep(event, url.pathname, r)).catch(() => saved(url.pathname)));
});

async function saved(path) {
  return (await caches.match(path)) || Response.error();
}

// Core files only ever come from one version's cache, so a saved page always matches its scripts
function keep(event, path, response) {
  if (response.ok && !FILES.includes(path) && !response.redirected) {
    const copy = response.clone();
    event.waitUntil(caches.open(PAGES).then((cache) => cache.put(path, copy)));
  }
  return response;
}

async function page(event, url) {
  const path = url.pathname.replace(/(.)\/$/, '$1');
  const network = fetch(event.request).then((r) => keep(event, path, r));
  const copy = () => caches.match(path);
  const slow = new Promise((resolve) => setTimeout(resolve, WAIT)).then(copy).then((hit) => hit || network);
  try {
    return await Promise.race([network, slow]);
  } catch {
    return (await copy()) || (await caches.match('/')) || Response.error();
  }
}
