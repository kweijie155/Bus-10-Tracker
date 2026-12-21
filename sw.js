// Lets the app open without a connection (a "service worker": the browser runs it beside the page and asks it for files).
// - The page itself is fetched fresh whenever possible, so a release shows at once. With no connection, or no answer
//   within 3 s, the copy saved last time is used.
// - The data files (stops, routes, timetable) and Leaflet come from the saved copy at once and are refreshed in the
//   background, so a newer copy shows the next time the app opens.
// - Live bus times and map tiles are never stored here. The page keeps the last bus times itself (up to 10 min old)
//   and shows them greyed as "Last known".
// Change CACHE to start afresh: the old copy is deleted when the new version takes over.
const CACHE = "bus10-v1";
const CORE = ["index.html", "manifest.webmanifest", "icon-180.png", "icon-512.png", "stops.json", "services.json", "firstlast.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (req.mode === "navigate") return e.respondWith(page(req, e));
  // Only this site's own files and Leaflet; the bus feed and map tiles go straight to the network.
  if (url.origin === location.origin || url.hostname === "cdnjs.cloudflare.com") e.respondWith(saved(req, e));
});

async function page(req, e) {
  const c = await caches.open(CACHE);
  const net = fetch(req).then(res => { if (res.ok) c.put("index.html", res.clone()); return res; });
  e.waitUntil(net.then(() => {}, () => {}));
  try {
    return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error("slow")), 3000))]);
  } catch (err) {
    return (await c.match("index.html")) || net;
  }
}

async function saved(req, e) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; });
  if (hit) { e.waitUntil(net.then(() => {}, () => {})); return hit; }
  return net;
}
