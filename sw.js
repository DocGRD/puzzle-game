/* Crown Garden app shell. Bump CACHE when index.html, engine.js, this file,
   the manifest, or the icons change. The new cache is filled on the visit that
   finds the update and takes control without reloading that visit. The
   following load uses it, online or offline. */
const CACHE = "crown-garden-shell-v14";
const SHELL = ["index.html", "engine.js", "commons.js", "settings.js", "daily.js", "curated.json", "curate.html", "curate.js", "manifest.json", "icon-192.png", "icon-512.png"].map(
  (path) => new URL(path, self.registration.scope).href
);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(async () => {
    const cache = await caches.open(CACHE);
    const index = await cache.match("index.html");
    if (index) await cache.put(new URL("./", self.registration.scope), index.clone());
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting();
});

function shellPath(url) {
  return url.pathname.replace(/\/index\.html$/, "/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const scopePath = shellPath(new URL("./", self.registration.scope));
  if (request.mode === "navigate" && shellPath(url) === scopePath) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put("index.html", response.clone());
        return response;
      } catch (e) {
        return (await cache.match("index.html")) || (await cache.match(new URL("./", self.registration.scope))) || Response.error();
      }
    })());
    return;
  }
  const curatedNav = new URL("curate.html", self.registration.scope);
  if (request.mode === "navigate" && url.pathname === curatedNav.pathname) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put("curate.html", response.clone());
        return response;
      } catch (e) {
        return (await cache.match("curate.html")) || Response.error();
      }
    })());
    return;
  }
  const curatedFile = new URL("curated.json", self.registration.scope);
  if (url.pathname === curatedFile.pathname) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (e) {
        return (await cache.match(request)) || (await cache.match("curated.json")) || Response.error();
      }
    })());
    return;
  }
  const fresh = /\.(?:js|html|json)$/.test(url.pathname);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (fresh) {
      try {
        const response = await fetch(request, { cache: "reload" });
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (e) {
        return (await cache.match(request)) || Response.error();
      }
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    } catch (e) {
      return cached || Response.error();
    }
  })());
});
