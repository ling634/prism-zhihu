const CACHE = "prism-offline-spectrum-v4";
const DEMOS = ["gap-year", "ai-programmers", "running-knees"];
const PAGES = ["/", ...DEMOS.map(id => `/map/${id}`)];
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(["/offline.html", "/icon.svg", "/prism-light.jpg", ...DEMOS.map(id => `/api/maps/${id}`)]);
    for (const page of PAGES) {
      try {
        const response = await fetch(page, { cache: "reload" });
        if (!response.ok) continue;
        const html = await response.clone().text();
        await cache.put(page, response);
        const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+(?:\?[^"#]*)?)"/g)].map(m => m[1].replaceAll("&amp;", "&"));
        await Promise.allSettled([...new Set(assets)].map(asset => cache.add(asset)));
      } catch { /* warm what is currently reachable */ }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("prism-offline-") && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never cache model requests, arbitrary query maps or router RSC responses as HTML.
  if (request.headers.get("RSC") === "1") return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try { const response = await fetch(request); if (response.ok && PAGES.includes(url.pathname)) await cache.put(url.pathname, response.clone()); return response; }
      catch { return await cache.match(url.pathname) || await cache.match("/offline.html"); }
    })());
  } else if (url.pathname.startsWith("/_next/static/") || DEMOS.some(id => url.pathname === `/api/maps/${id}`) || url.pathname === "/icon.svg" || url.pathname === "/prism-light.jpg") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});
