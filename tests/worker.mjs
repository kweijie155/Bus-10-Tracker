// The offline copy (sw.js), on a made-up server that can fail, stall or change. The app sits in /Bus-10-Tracker/ as on GitHub Pages,
// next to another app on the same address. Leaflet, the feed and the map pictures come from a second made-up address.
import { ROOT, LEAF, launch } from "./serve.mjs";
import { suite, wait } from "./kit.mjs";
import http from "http";
import fs from "fs";
import path from "path";

const { check, group, done } = suite("worker"), browser = await launch(), DIR = "/Bus-10-Tracker/";
const TYPES = { ".html": "text/html", ".png": "image/png", ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
let port = 8780;

// maxAge: GitHub Pages lets browsers reuse files for 600 s. 0 makes every request reach the server.
async function site({ swPrefix = "", maxAge = 600 } = {}) {
  const A = port++, B = port++, s = { rules: {}, hits: [], version: "one", down: false, base: `http://127.0.0.1:${A}${DIR}` };
  const text = f => fs.readFileSync(f, "utf8").replaceAll("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/", `http://127.0.0.1:${B}/leaflet/`).replaceAll("https://arrivelah2.busrouter.sg/", `http://127.0.0.1:${B}/feed/`).replaceAll("https://www.onemap.gov.sg/", `http://127.0.0.1:${B}/tiles/`);
  const app = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname); s.hits.push(p);
    const name = p.startsWith(DIR) ? p.slice(DIR.length) || "index.html" : null, r = s.rules[name ?? p] || (s.rules.code && /\.(html|js|css)$/.test(name || "") && name !== "sw.js" ? s.rules.code : {});
    if (r.delay) await wait(r.delay);
    if (r.status) { res.writeHead(r.status, { "content-type": "text/html" }); return res.end("<h1>error " + r.status + "</h1>"); }
    if (name === null) { res.writeHead(200, { "content-type": p.endsWith(".json") ? "application/json" : "text/html" }); return res.end(p.endsWith(".json") ? "{}" : "<h1>another app</h1>"); }
    const f = path.join(ROOT, name);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("missing"); }
    const ext = path.extname(f);
    res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": "max-age=" + maxAge });
    if (![".html", ".js"].includes(ext)) return fs.createReadStream(f).pipe(res);
    let t = text(f);
    if (name === "index.html") t = t.replace("<title>", (s.extra || "") + "<title>").replace("<title>", `<meta name="v" content="${s.version}"><title>`);
    else if (name === "sw.js") t = swPrefix + t;
    else if (name.endsWith(".js")) t += `\n;(window.__v ||= new Set()).add(${JSON.stringify(s.version)});`;
    res.end(t);
  });
  const far = http.createServer((req, res) => {
    const p = req.url.split("?")[0], H = { "access-control-allow-origin": "*" };
    if (p.startsWith("/leaflet/")) { res.writeHead(200, { ...H, "content-type": p.endsWith("js") ? "text/javascript" : "text/css" }); return res.end(fs.readFileSync(LEAF + path.basename(p).replace(".min", ""))); }
    if (p.startsWith("/feed/")) { res.writeHead(200, { ...H, "content-type": "application/json" }); return res.end('{"services":[]}'); }
    res.writeHead(404, H); res.end();
  });
  const listen = (srv, p) => new Promise(ok => srv.listen(p, "127.0.0.1", ok));
  await listen(app, A); await listen(far, B);
  s.stop = () => { for (const x of [app, far]) { x.close(); x.closeAllConnections(); } };
  s.back = () => listen(app, A);
  const context = await browser.createBrowserContext(), page = await context.newPage();
  Object.assign(s, { page, errors: [] });
  page.on("pageerror", e => s.errors.push(String(e)));
  s.visit = async (url = s.base) => { const t0 = Date.now(); let res = null, err = null; try { res = await page.goto(url, { waitUntil: "load", timeout: 15000 }); } catch (e) { err = String(e); } await wait(500); return { ms: Date.now() - t0, status: res && res.status(), err, ...(await page.evaluate(() => ({ v: (document.querySelector("meta[name=v]") || {}).content || "", ring: !!document.getElementById("heroTime"), time: (document.getElementById("heroTime") || {}).textContent, mods: [...(window.__v || [])], body: document.body.innerText.slice(0, 60) })).catch(() => ({}))) }; };
  s.ready = async () => { await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(ok => navigator.serviceWorker.controller ? ok() : navigator.serviceWorker.addEventListener("controllerchange", ok)))); await wait(900); };
  s.caches = () => page.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map(r => r.url); return o; });
  s.close = async () => { await context.close(); s.stop(); };
  return s;
}
const other = s => new URL("/other/", s.base).href;

group("other apps' copies", async () => {
  const s = await site();
  await s.visit(other(s));
  await s.page.evaluate(async () => { for (const k of ["other-app-v1", "workbox-precache", "my-bus10-notes", "bus10-v1", "bus10-v0"]) await (await caches.open(k)).put("/keep", new Response(k)); });
  await s.visit(); await s.ready();
  const keep = await s.page.evaluate(async () => { const o = {}; for (const k of await caches.keys()) { const r = await (await caches.open(k)).match("/keep"); if (r) o[k] = await r.text(); } return o; });
  check("caches: other apps on the same address keep theirs, with their contents", keep["other-app-v1"] === "other-app-v1" && keep["workbox-precache"] && keep["my-bus10-notes"], keep);
  check("caches: Bus 10's own old copies are deleted", !keep["bus10-v1"] && !keep["bus10-v0"], keep);
  s.version = "two"; await s.visit(); await wait(800);
  const names = Object.keys(await s.caches());
  check("caches: still there after an update of Bus 10", ["other-app-v1", "workbox-precache", "my-bus10-notes"].every(k => names.includes(k)), names);
  await s.page.evaluate(() => fetch("/other/data.json").then(r => r.text())); await s.page.evaluate(() => fetch("notes.json").then(r => r.text(), () => 0)); await wait(400);
  const all = Object.values(await s.caches()).flat();
  check("caches: files of other apps, unlisted files, the feed and map pictures are never kept", !all.some(u => /other\/data|notes\.json|\/feed\/|\/tiles\//.test(u)), all);
  check("caches: Leaflet is kept, so the map's code works offline", all.filter(u => /\/leaflet\/leaflet\.min\.(js|css)$/.test(u)).length === 2, all.filter(u => /leaflet/.test(u)));
  await s.close();
});

group("errors and slow answers", async () => {
  const s = await site({ maxAge: 0 });
  await s.visit(); await s.ready(); await s.visit(); await wait(600);
  s.rules["index.html"] = { status: 503 }; let v = await s.visit();
  check("503: the saved app opens instead of the error page", v.ring && v.v === "one" && s.errors.length === 0, [v, s.errors]);
  s.rules = {}; s.stop(); v = await s.visit();
  check("server gone: the saved app opens, and the error page never replaced it", v.ring && v.v === "one", v);
  await s.back(); s.rules.code = { delay: 7000 }; v = await s.visit();
  check("slow network: the saved app opens after about 3 s", v.ring && v.ms > 2500 && v.ms < 5500, v);
  s.rules = {}; await wait(4500);
  const miss = await s.page.evaluate(() => Promise.all(["nothing.js", "nothing.json", "js/nothing.js", "nothing.png"].map(u => fetch(u).then(async r => [r.status, (await r.text()).includes("<html")], () => ["failed", false]))));
  check("missing files: stay missing, never the app's page", miss.every(m => m[0] === 404 && !m[1]), miss);
  s.stop();
  const off = await s.page.evaluate(() => Promise.all(["nothing.js", "nothing.json", "nothing.png"].map(u => fetch(u).then(r => r.status, () => "failed"))));
  check("missing files offline: fail plainly", off.every(m => m === "failed"), off);
  await s.close();
});

group("nothing saved", async () => {
  const s = await site({ maxAge: 0 });
  await s.visit(); await s.ready();
  const wipe = () => s.page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await wipe(); s.rules.code = { status: 503 }; let v = await s.visit();
  check("nothing saved and a 503: the error is shown as it is", v.status === 503 && !v.ring && /error 503/.test(v.body || ""), v);
  s.rules = {}; v = await s.visit(); await wait(600);
  check("nothing saved, server fine: opens normally and is saved again", v.ring && Object.values(await s.caches()).flat().some(u => u.endsWith("/index.html")), [v, await s.caches()]);
  await wipe(); s.stop(); v = await s.visit();
  check("nothing saved and no server: a plain failure, not a blank app", !!v.err && !v.ring, v);
  await s.close();
});

group("a new release", async () => {
  const s = await site();
  await s.visit(); await s.ready();
  s.version = "two"; let v = await s.visit();
  check("release: shows the first time the app is opened after it", v.v === "two" && (!v.mods.length || v.mods.join() === "two"), v);
  await wait(700); s.stop(); v = await s.visit();
  check("release: is what opens offline afterwards", v.v === "two" && v.ring && (!v.mods.length || v.mods.join() === "two"), v);
  await s.back(); s.version = "three";
  const slow = fs.existsSync(ROOT + "/js/app.js") ? "js/app.js" : "index.html";
  s.rules[slow] = { delay: 5000 }; v = await s.visit();
  check("release half arrived on a slow network: the whole old version opens, never a mix", v.v === "two" && v.ring && (!v.mods.length || v.mods.join() === "two"), v);
  s.rules = {}; await wait(4200); v = await s.visit();
  check("release: the next time, the whole new one", v.v === "three" && (!v.mods.length || v.mods.join() === "three") && s.errors.length === 0, [v, s.errors]);
  s.version = "four"; s.rules[slow] = { status: 404 }; v = await s.visit(); await wait(500); s.stop(); const w = await s.visit();
  check("release with a file missing: the last whole version keeps working, also offline", v.ring && w.ring && w.v === "three" && (!w.mods.length || w.mods.join() === "three"), [v, w]);
  s.rules = {}; await s.back(); s.version = "five"; s.extra = '<link rel="modulepreload" href="js/config.js"><link rel="modulepreload" href="js/not-known-yet.js">';
  v = await s.visit(); s.stop(); const z = await s.visit();
  check("release with a script this worker doesn't know: opens online, and offline the last whole version opens", v.v === "five" && v.ring && z.v !== "five" && z.ring, [v, z]);
  await s.close();
});

group("saving fails", async () => {
  // This copy of sw.js can't write to its cache once it is running, and counts promises nobody handled.
  const s = await site({ swPrefix: 'let bad = 0; self.addEventListener("unhandledrejection", () => bad++); self.addEventListener("message", e => { if (e.data === "full") Cache.prototype.put = Cache.prototype.addAll = () => Promise.reject(new DOMException("full", "QuotaExceededError")); if (e.data === "bad") e.ports[0].postMessage(bad); });\n' });
  await s.visit(); await s.ready();
  await s.page.evaluate(() => navigator.serviceWorker.controller.postMessage("full"));
  s.version = "two"; const v = await s.visit(); await s.page.evaluate(() => fetch("stops.json").then(r => r.text())); await wait(900);
  check("cache full: the new version still opens from the network", v.ring && v.v === "two" && (!v.mods.length || v.mods.join() === "two"), v);
  const bad = await s.page.evaluate(() => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); navigator.serviceWorker.controller.postMessage("bad", [c.port2]); }));
  check("cache full: no unhandled promise in the worker", bad === 0, bad);
  s.stop(); const w = await s.visit();
  check("cache full: the older saved version still opens offline", w.ring && w.v === "one", w);
  await s.close();
});

group("offline start", async () => {
  const s = await site();
  await s.visit(); await s.ready(); s.stop();
  for (const h of ["", "index.html", "index.html#near", "?from=home"]) { const v = await s.visit(s.base + h); check("offline start: " + (h || "the folder address"), v.ring && !v.err, v); }
  await s.visit(s.base + "#near"); await s.page.type("#q", "10"); await wait(500);
  const n = await s.page.evaluate(() => [document.querySelectorAll("#busList a").length, document.querySelectorAll("#nearList a").length]);
  check("offline start: stop and bus search work", n[0] > 0 && n[1] > 0 && s.errors.length === 0, [n, s.errors]);
  await s.close();
});

const failed = await done(4);
await browser.close();
process.exit(failed ? 1 : 0);
