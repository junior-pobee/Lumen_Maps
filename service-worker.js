const CACHE_PREFIX = "lumen-maps-";
const CACHE_NAME = CACHE_PREFIX + "pwa-v33";
const APP_SCOPE = new URL(self.registration.scope);
const APP_URLS = [
  new URL("./", APP_SCOPE).href,
  new URL("./index.html", APP_SCOPE).href,
  new URL("./app.js?v=20261218-white-progressive-labels-v2", APP_SCOPE).href,
  new URL("./lumen-glass.css?v=20261228-loader-map-icon-v4", APP_SCOPE).href,
  new URL("./mapload.jpg", APP_SCOPE).href,
  new URL("./grand-lumen-icon.svg", APP_SCOPE).href,
  new URL("./icons/lumen-maps-icon.svg", APP_SCOPE).href,
  new URL("./icons/grand-lumen-icon.svg", APP_SCOPE).href,
  new URL("./icons/grand-lumen-192.png", APP_SCOPE).href,
  new URL("./icons/grand-lumen-512.png", APP_SCOPE).href,
  new URL("./icons/grand-lumen-maskable-512.png", APP_SCOPE).href,
  new URL("./manifest.webmanifest", APP_SCOPE).href
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_URLS.map(async url => {
      try {
        const response = await fetch(url, { cache: "no-cache" });
        if (response.ok) await cache.put(url, response);
      } catch {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_SCOPE.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(new URL("./", APP_SCOPE).href, response.clone());
        return response;
      } catch {
        return await cache.match(request) || await cache.match(new URL("./", APP_SCOPE).href) || Response.error();
      }
    }
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch {
      return await cache.match(request) || Response.error();
    }
  })());
});
