// La sesión vive en localStorage. Actualizar solo la caché de esta aplicación.
const CACHE = 'moldovan-power-v3.3.1';
const HOME = new URL('./', self.registration.scope).href;
const ASSETS = ['./', './index.html', './MoldovanPower.html', './manifest.webmanifest', './MoldovanPower_logo.svg', './icon-192.png', './icon-512.png'];
const SCRIPTS = new Set([
  'https://cdn.tailwindcss.com/',
  'https://unpkg.com/react@18/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@7.28.5/babel.min.js'
]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key === 'mp-v2' || (key.startsWith('moldovan-power-') && key !== CACHE))
      .map(key => caches.delete(key)));
    await self.clients.claim();
    // Se necesitan también al primer arranque sin red tras la actualización.
    // Una CDN caída no debe bloquear la activación del HTML nuevo.
    const cache = await caches.open(CACHE);
    await Promise.allSettled([...SCRIPTS].map(async url => {
      const mode = url.startsWith('https://cdn.tailwindcss.com/') ? 'no-cors' : 'cors';
      const response = await fetch(url, { mode, credentials: 'omit', signal: AbortSignal.timeout(8000) });
      if (response.ok || response.type === 'opaque') await cache.put(url, response);
    }));
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const isScript = SCRIPTS.has(request.url);
  if (!request.url.startsWith(HOME) && !isScript) return;
  const navigation = request.mode === 'navigate';
  if (!navigation && !isScript && !ASSETS.some(path => new URL(path, HOME).href === request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Para el HTML, revalidar siempre que haya conexión. Nunca recargar una sesión abierta.
    const key = navigation ? HOME : request;
    if (!navigation) {
      const match = await cache.match(key);
      if (match) return match;
    }
    try {
      const response = await fetch(request, navigation ? { cache: 'no-cache' } : {});
      if (response.ok || response.type === 'opaque') {
        if (!navigation || response.headers.get('content-type')?.includes('text/html')) {
          await cache.put(key, response.clone()).catch(() => {});
        }
        return response;
      }
      return (await cache.match(key)) || response;
    } catch (error) {
      return (await cache.match(key)) || Response.error();
    }
  })());
});
