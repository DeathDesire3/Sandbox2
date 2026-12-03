/* Offline support: network first (so updates arrive), cached copy when offline. */
const CACHE = "sundown-county-v12";
const CORE = ["./", "index.html", "manifest.webmanifest", "game/style.css", "game/log.js", "game/mapdata.js", "game/world.js", "game/data.js", "game/gangs.js", "game/interior.js", "game/art.js", "game/entities.js", "game/sim.js", "game/audio.js", "game/scene.js", "game/ui.js", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req, { cache: "no-cache" }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(hit => hit || caches.match("index.html"))));
});
