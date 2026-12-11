const CACHE = "hunter-system-v1.1.0";
const ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/main.js",
  "./js/state.js",
  "./js/rules.js",
  "./js/chunker.js",
  "./js/views.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./fonts/LICENSE-Chakra-Petch.txt",
  "./fonts/LICENSE-IBM-Plex-Sans.txt",
  "./fonts/LICENSE-IBM-Plex-Mono.txt",
  "./fonts/chakra-petch-regular.woff2",
  "./fonts/chakra-petch-semibold.woff2",
  "./fonts/ibm-plex-sans-regular.woff2",
  "./fonts/ibm-plex-mono-regular.woff2",
  "./sw.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("hunter-system-") && key !== CACHE).map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok && new URL(request.url).pathname.startsWith(new URL(self.registration.scope).pathname)) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match("./index.html"))));
});
