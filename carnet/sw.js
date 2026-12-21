// Carnet hors connexion : le réseau d'abord, la dernière copie si la montagne coupe le réseau.
const CACHE = "carnet-v2";
const OK = u => u.origin === self.location.origin || /(^|\.)wikimedia\.org$|fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);

self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "manifest.webmanifest"])).catch(() => {})); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !OK(u)) return; // la feuille Google et le script de la charte passent toujours par le réseau
  // pages du carnet : on redemande toujours au serveur (sinon le cache du navigateur garde l’ancienne version 10 min)
  const req = u.origin === self.location.origin ? new Request(e.request.url, { cache: "no-cache", credentials: "same-origin" }) : e.request;
  e.respondWith(fetch(req).then(r => {
    if (r && (r.ok || r.type === "opaque")) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: u.origin === self.location.origin })));
});
