// Shared by the regression tests: opens the app with a made-up feed, a clock the test controls and, if asked, broken storage.
import { LEAF, serve, launch } from "./serve.mjs";
import fs from "fs";

export const wait = ms => new Promise(r => setTimeout(r, ms));
export const MIN = 60000;
const CORS = { "Access-Control-Allow-Origin": "*" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const iso = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19) + "+08:00";

// One suite: check() notes a result, group() runs one scenario (several run at once), done() prints and exits.
export function suite(name) {
  const lines = [], jobs = [];
  let failed = 0;
  const check = (what, ok, got) => { lines.push((ok ? "PASS " : "FAIL ") + what + (ok ? "" : "  got: " + JSON.stringify(got))); if (!ok) failed++; };
  return {
    check,
    group: (title, fn) => jobs.push([title, fn]),
    async done(width = 4) {
      const only = process.env.ONLY, todo = jobs.filter(j => !only || j[0].includes(only));
      await Promise.all(Array.from({ length: width }, async () => {
        for (let j; (j = todo.shift());) try { await Promise.race([j[1](), wait(90000).then(() => { throw new Error("still running after 90 s"); })]); } catch (e) { check(j[0] + ": ran to the end", false, String(e && e.stack || e).slice(0, 600)); }
      }));
      console.log(lines.join("\n") + "\n" + name + ": " + (lines.length - failed) + " of " + lines.length + " passed");
      return failed;
    },
  };
}

// A bus `inMs` from now. `o` sets anything else: dest, origin, visit, load, type, gps, lat, lng.
export const bus = (inMs, o = {}) => ({ inMs, load: "SEA", type: "DD", visit: 1, origin: "75009", dest: "16009", gps: true, lat: 1.3091, lng: 103.9121, ...o });
export const svc = (no, ...buses) => ({ no, buses });

const wire = (services, now) => ({ services: services.map(s => {
  const b = s.buses.map(x => x && ({ time: iso(now + x.inMs), duration_ms: x.inMs, lat: x.gps ? x.lat : 0, lng: x.gps ? x.lng : 0, load: x.load, feature: "WAB", type: x.type, monitored: x.gps ? 1 : 0,
    ...(x.visit ? { visit_number: x.visit } : {}), ...(x.origin ? { origin_code: x.origin } : {}), ...(x.dest ? { destination_code: x.dest } : {}) }));
  return { no: s.no, operator: "SBST", next: b[0] || null, subsequent: b[1] || null, next2: b[1] || null, next3: b[2] || null };
}) });

// `feed(stop)` returns a list of svc(), { status }, { raw: anything }, { hang: true } or { delay, services }.
export async function open(browser, base, { hash = "", feed = () => [], storage = {}, init, geo, deny, at, width = 390, height = 844, mobile = true, reduce = false, leaflet = true, tiles = true } = {}) {
  // Chrome now and then refuses a new window while it is closing another; that is about the test machine, not the app, so ask again.
  let context; for (let i = 0; !context; i++) try { context = await browser.createBrowserContext(); } catch (e) { if (i > 4) throw e; await wait(200); }
  const page = await context.newPage(), origin = new URL(base).origin;
  const t = { page, context, feed, errors: [], calls: [], active: 0, most: 0, leaflet, tiles, skew: at ? Date.parse(at) - Date.now() : 0 };
  const cdp = await page.createCDPSession();
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.setBypassServiceWorker(true);
  if (geo) { await context.overridePermissions(origin, ["geolocation"]); await page.setGeolocation(geo); }
  await page.evaluateOnNewDocument((skew, storage, deny) => {
    const real = Date.now.bind(Date); window.__skew = skew; Date.now = () => real() + window.__skew;
    try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); for (const k in storage) localStorage.setItem(k, storage[k]); } } catch (e) {}
    if (deny) navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({ code: 1, message: "User denied" }), 30);
  }, t.skew, storage, !!deny);
  if (init) await page.evaluateOnNewDocument(init);
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  if (reduce) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  page.on("pageerror", e => t.errors.push(String(e)));
  await page.setRequestInterception(true);
  page.on("requestfailed", r => { const c = r.url().includes("arrivelah") && t.calls.find(x => x.req === r); if (c && !c.done) { c.done = c.dropped = true; t.active--; } });
  page.on("request", async req => {
    const u = req.url(), ok = (contentType, body) => req.respond({ status: 200, headers: CORS, contentType, body }).catch(() => {});
    if (u.startsWith(origin)) return req.continue();
    if (u.startsWith("https://arrivelah2.busrouter.sg/")) {
      const id = new URL(u).searchParams.get("id"), call = { id, req, at: Date.now() };
      t.calls.push(call); t.most = Math.max(t.most, ++t.active);
      let r = t.feed(id, t);
      if (r.hang) return;
      if (r.delay) { await wait(r.delay); r = r.services; }
      if (call.done) return;
      call.done = true; t.active--;
      const status = r.status || 200, body = r.status ? "error" : JSON.stringify("raw" in r ? r.raw : wire(r, Date.now() + t.skew));
      return req.respond({ status, headers: CORS, contentType: "application/json", body }).catch(() => {});
    }
    if (u.includes("leaflet.min.")) { if (!t.leaflet) return req.abort(); return u.endsWith("js") ? ok("text/javascript", fs.readFileSync(LEAF + "leaflet.js")) : ok("text/css", fs.readFileSync(LEAF + "leaflet.css")); }
    if (u.startsWith("https://www.onemap.gov.sg/") && t.tiles) return ok("image/png", PNG);
    return req.abort();
  });
  t.jump = async ms => { t.skew += ms; await page.evaluate(s => { window.__skew = s; }, t.skew); await wait(1150); };   // the app redraws once a second
  t.refresh = async (ms = 350) => { await page.evaluate(() => dispatchEvent(new Event("online"))); await wait(ms); };      // asks the feed again now
  t.hash = async (h, ms = 700) => { await page.evaluate(x => { location.hash = x; }, h); await wait(ms); };
  t.text = q => page.evaluate(q => { const e = document.querySelector(q); return e ? e.textContent.replace(/\s+/g, " ").trim() : null; }, q);
  t.ids = (...ids) => page.evaluate(ids => Object.fromEntries(ids.map(i => [i, (document.getElementById(i) || { textContent: null }).textContent])), ids);
  t.focus = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { tag: e.tagName, id: e.id, href: e.getAttribute("href"), text: (e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60), top: r.top, bottom: r.bottom, outline: getComputedStyle(e).outlineStyle, view: (e.closest(".view") || {}).id || "" }; });
  t.rows = () => page.evaluate(() => [...document.querySelectorAll("#svcList a")].map(a => ({ no: a.querySelector(".badge").textContent, dest: a.querySelector(".rt b").textContent, next: a.querySelector(".next").textContent, later: a.querySelector(".later").textContent, href: a.getAttribute("href"), label: a.getAttribute("aria-label") })));
  t.close = () => context.close();
  await page.goto(base + hash, { waitUntil: "load" });
  await wait(1100);
  return t;
}
export const secs = t => { const p = String(t).split(":").map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
export async function start(port) { const server = await serve(port), browser = await launch(); return { browser, base: `http://127.0.0.1:${port}/index.html`, stop: async () => { await browser.close(); server.close(); server.closeAllConnections(); } }; }
