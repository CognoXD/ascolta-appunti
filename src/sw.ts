/// <reference lib="webworker" />
// Service worker: keeps the app usable offline and adds the cross-origin isolation headers that
// GitHub Pages cannot send (onnxruntime-web needs them to run on several threads).
export {};
const sw = self as unknown as ServiceWorkerGlobalScope;

// The string is replaced at build time (vite.config.ts) with dist/precache.json: { hash, files }.
// JSON.parse keeps the minifier from folding the placeholder away.
const PRECACHE = JSON.parse("__PRECACHE_MANIFEST__") as { hash: string; files: string[]; lazy: string[] };
const APP_CACHE = `ascolta-app-${PRECACHE.hash}`;
const VOICE_CACHE = "ascolta-voices-v1"; // shared with src/speech/cache.ts
const SCOPE = new URL(sw.registration.scope);
const INDEX = new URL("index.html", SCOPE).href;
// Large runtimes, cached on first use rather than at install (they are only needed once a voice loads).
const LAZY = new URL("vendor/", SCOPE).pathname;
const isLazy = (url: URL) => url.pathname.startsWith(LAZY) || url.pathname.endsWith(".wasm");

sw.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await cache.addAll(PRECACHE.files.map((f) => new URL(f, SCOPE).href));
      // First install: take over at once so the page can reload isolated. An update instead waits
      // until every window is closed, so a running session never loses the files it was built with.
      if (!sw.registration.active) await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("ascolta-app-") && name !== APP_CACHE) await caches.delete(name);
      }
      // Runtime files of older versions (their folders carry the version): drop them, keep the voices.
      const current = new Set(PRECACHE.lazy.map((f) => new URL(f, SCOPE).href));
      const voices = await caches.open(VOICE_CACHE);
      for (const request of await voices.keys()) {
        const url = new URL(request.url);
        if (url.origin === SCOPE.origin && isLazy(url) && !current.has(url.href)) await voices.delete(request);
      }
      await sw.clients.claim();
    })(),
  );
});

function isolate(response: Response): Response {
  if (response.type === "opaque" || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function cacheFirst(request: Request, cacheName: string, key: Request | string = request): Promise<Response> {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.status === 200) await cache.put(key, response.clone());
  return response;
}

async function sameOrigin(request: Request): Promise<Response> {
  if (request.mode === "navigate") {
    const shell = await caches.match(INDEX);
    return shell ?? fetch(request);
  }
  // ignoreVary: module scripts carry an Origin header the precache requests lacked (Vary: Origin).
  const hit = await caches.match(request, { cacheName: APP_CACHE, ignoreVary: true });
  if (hit) return hit;
  if (isLazy(new URL(request.url))) return cacheFirst(request, VOICE_CACHE);
  return fetch(request);
}

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === SCOPE.origin) {
    event.respondWith(sameOrigin(request).then(isolate));
  } else if (url.hostname === "cdn.jsdelivr.net") {
    // Kokoro's bundled runtime loads its WASM from jsDelivr.
    event.respondWith(cacheFirst(request, VOICE_CACHE));
  }
});
