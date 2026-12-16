const CACHE = "hunter-system-v1.8.0";
const ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/main.js",
  "./js/state.js",
  "./js/rules.js",
  "./js/chunker.js",
  "./js/presets.js",
  "./js/ai/models.json",
  "./js/ai/contracts.js",
  "./js/ai/prompts.js",
  "./js/ai/llm.js",
  "./vendor/wllama/index.js",
  "./vendor/wllama/wasm/wllama.wasm",
  "./vendor/wllama/LICENCE",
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
  "./presets/running.json",
  "./presets/gym-strength.json",
  "./presets/home-fitness.json",
  "./presets/trekking-prep.json",
  "./presets/coding-practice.json",
  "./presets/system-design.json",
  "./presets/build-and-ship.json",
  "./presets/finance-habits.json",
  "./presets/writing.json",
  "./presets/exam-prep.json",
  "./presets/reading.json",
  "./presets/language-learning.json",
  "./presets/content-creation.json",
  "./presets/career-job-search.json",
  "./presets/sleep-routine.json",
  "./presets/mindfulness.json",
  "./presets/digital-detox.json",
  "./presets/cooking-nutrition.json",
  "./presets/relationships.json",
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
  event.respondWith(caches.match(request).then(async (cached) => {
    let response = cached;
    if (!response) {
      try {
        response = await fetch(request);
        if (response.ok && new URL(request.url).pathname.startsWith(new URL(self.registration.scope).pathname)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
      } catch {
        response = await caches.match("./index.html");
      }
    }
    if (request.mode !== "navigate" || !response) return response;
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    headers.delete("Content-Encoding");
    headers.delete("Transfer-Encoding");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }));
});
