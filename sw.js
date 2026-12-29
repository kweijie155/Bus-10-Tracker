// Lets the app open without a connection (a "service worker": the browser runs it beside the page and asks it for files).
// - CODE (the page and its scripts) is always one whole version. Opening the app fetches all of it afresh; if all of it arrives
//   within 3 s that version opens and is saved. With no connection, an error from the server, a file missing or a slow answer,
//   the last whole version saved opens instead. Old and new files are never mixed.
// - FILES (stops, routes, timetable, icons) and Leaflet come from the saved copy at once and are refreshed in the background.
// - Live bus times and map pictures are never stored here. The page keeps the last bus times itself (up to 10 min old)
//   and shows them greyed as "Last known".
// Only Bus 10's own saved copies are ever deleted: other apps at the same github.io address keep theirs.
const CODE = [
  "index.html", "css/app.css",
  "js/app.js", "js/config.js", "js/data.js", "js/dom.js", "js/feed.js", "js/format.js", "js/geo.js", "js/map.js", "js/motion.js", "js/navigation.js",
  "js/near-view.js", "js/ring.js", "js/route-view.js", "js/routes.js", "js/screen.js", "js/status.js", "js/stop-view.js", "js/storage.js", "js/timetable.js",
];
const FILES = ["manifest.webmanifest", "icon-180.png", "icon-512.png", "stops.json", "services.json", "firstlast.json"];
const LATER = ["routes.json"];   // saved the first time the map needs it
const LEAFLET = ["https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js", "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"];
const KEPT = "bus10-files-v3", APP = "bus10-app-";   // each version of the app is saved under APP + the time it was fetched
const POINTER = "app-current";                      // an entry in KEPT holding the name of the version to open
const SCOPE = new URL(self.registration.scope).pathname, SLOW = 3000;

const ask = f => fetch(new Request(f, { cache: "no-cache" }));   // no-cache: check with the server, or GitHub's 10 min browser copy hides a release
// The app's own files are handed out marked no-cache too. GitHub marks them good for 10 min, and a browser that keeps a script in
// memory that long would pair it with a newer page.
const own = async res => { const h = new Headers(res.headers); h.set("cache-control", "no-cache"); h.delete("content-encoding"); h.delete("content-length"); return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h }); };
const good = res => { if (!res.ok) throw new Error("HTTP " + res.status); return res; };
const find = (cache, f) => caches.open(cache).then(c => c.match(f)).catch(() => undefined);
const current = async () => { const p = await find(KEPT, POINTER); return p ? p.text() : null; };

// Fetches the whole app. Resolves to { name, page }: the saved version's name ("" if it couldn't be saved) and the page itself.
// Rejects unless every file arrived.
let fetching = null;
function latest() { return fetching ||= fetchApp().finally(() => { fetching = null; }); }
async function fetchApp() {
  const files = await Promise.all(CODE.map(async f => { const res = await own(good(await ask(f))); return { f, res, text: await res.clone().text() }; }));
  const page = files[0].res, was = await current();
  if (was) {
    const old = await Promise.all(CODE.map(f => find(was, f).then(r => r && r.text())));
    if (files.every((x, i) => x.text === old[i])) return { name: was, page };
  }
  // A release with a file this worker doesn't know yet: use it from the network, but leave saving it to the new sw.js that comes with it.
  if ([...files[0].text.matchAll(/(?:href|src)="((?:js|css)\/[^"]+)"/g)].some(m => !CODE.includes(m[1]))) return { name: "", page };
  const name = APP + Date.now();
  try {
    const c = await caches.open(name);
    await Promise.all(files.map(x => c.put(x.f, x.res.clone())));
    await (await caches.open(KEPT)).put(POINTER, new Response(name));   // from here on this version is the one that opens
  } catch (e) {
    await caches.delete(name).catch(() => {});
    return { name: "", page };
  }
  await tidy().catch(() => {});
  return { name, page };
}
// Deletes Bus 10's outdated copies, keeping the version before the current one: a page that opened with it may still be loading.
async function tidy() {
  const keys = await caches.keys(), apps = keys.filter(k => /^bus10-app-\d+$/.test(k)).sort(), now = await current();
  const old = keys.filter(k => /^bus10-(files-)?v\d+$/.test(k) && k !== KEPT);
  await Promise.all([...old, ...apps.slice(0, -2).filter(k => k !== now)].map(k => caches.delete(k)));
}

self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(KEPT);
  await Promise.all(FILES.map(async f => c.put(f, good(await ask(f)))));
  if (!(await latest()).name) throw new Error("Couldn't save the app");
  await Promise.allSettled(LEAFLET.map(async f => c.put(f, good(await fetch(f)))));   // nice to have: the app works without the map
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil(tidy().catch(() => {}).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (LEAFLET.includes(url.href)) return e.respondWith(kept(e, url.href));
  if (url.origin !== location.origin || !url.pathname.startsWith(SCOPE)) return;   // the feed, map pictures and other apps go straight to the network
  const f = url.pathname.slice(SCOPE.length);
  if (req.mode === "navigate") { if (f === "" || f === "index.html") e.respondWith(page(e)); return; }
  if (CODE.includes(f)) e.respondWith(code(e, f));
  else if (FILES.includes(f) || LATER.includes(f)) e.respondWith(kept(e, f));
});

// Which version each open page was given, so its scripts come from the same one.
const given = new Map();
const give = (e, name) => { given.set(e.resultingClientId, name); if (given.size > 20) given.delete(given.keys().next().value); };

async function page(e) {
  const fresh = latest();
  e.waitUntil(fresh.catch(() => {}));   // a slow version still gets saved for next time
  const got = await Promise.race([fresh.catch(() => null), new Promise(ok => setTimeout(ok, SLOW, null))]);
  if (got && !got.name && e.resultingClientId) { give(e, ""); return got.page; }   // not saved: this page and its scripts come from the network
  const name = (got && got.name) || await current(), hit = name && await find(name, "index.html");
  if (hit) { give(e, name); return hit; }
  // Nothing saved: wait for the network, and if it answers with an error, show that error.
  return fresh.then(x => { give(e, x.name); return x.page; }, () => fetch(e.request));
}
async function code(e, f) {
  const mine = given.get(e.clientId), name = mine === "" ? null : mine || await current();
  return (name && await find(name, f)) || ask(f).then(own);
}
async function kept(e, f) {
  const hit = await find(KEPT, f), net = LEAFLET.includes(f) ? fetch(f) : ask(f);
  e.waitUntil(net.then(res => res.ok && caches.open(KEPT).then(c => c.put(f, res.clone()))).catch(() => {}));
  return hit || net;
}
