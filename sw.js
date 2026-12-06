const CACHE = "marginalia-v1";

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./config.js",
  "./css/app.css",
  "./js/app.js",
  "./js/backup.js",
  "./js/db.js",
  "./js/graph.js",
  "./js/icons.js",
  "./js/markdown.js",
  "./js/model.js",
  "./js/render.js",
  "./js/review.js",
  "./js/seed.js",
  "./js/sync.js",
  "./js/util.js",
  "./fonts/fraunces-latin.woff2",
  "./fonts/fraunces-latin-italic.woff2",
  "./fonts/source-serif-latin.woff2",
  "./fonts/source-serif-latin-italic.woff2",
  "./fonts/outfit-latin.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      try {
        const fresh = await fetch(request);
        if (fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put(request, fresh.clone());
        }
        return fresh;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const home = await caches.match("./index.html");
          if (home) return home;
        }
        throw new Error("offline");
      }
    })(),
  );
});
