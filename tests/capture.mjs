// Captures the app in each state with a mocked feed, for the design review.
import { APP, ROOT, HERE, LEAF, serve, launch } from "./serve.mjs";
import fs from "fs";
import zlib from "zlib";

const OUT = process.argv[2] || ROOT + "/.impeccable/review";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.unlinkSync(OUT + "/" + f);

// A dark 256 px tile with grey "roads", standing in for the real dark street map offline.
function tilePng() {
  const W = 256, raw = Buffer.alloc((W * 3 + 1) * W);
  for (let y = 0; y < W; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const road = (x % 64 < 4) || (y % 80 < 4) || Math.abs(x - y) < 3;
      const o = y * (W * 3 + 1) + 1 + x * 3;
      raw[o] = road ? 44 : 18; raw[o + 1] = road ? 46 : 20; raw[o + 2] = road ? 52 : 25;
    }
  }
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 0xff] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const TILE = tilePng();
const iso = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19) + "+08:00";
const bus = (inMs, load, type, gps, lat, lng, dest = "16009") => ({ time: iso(Date.now() + inMs), duration_ms: inMs, lat, lng, load, feature: "WAB", type, visit_number: 1, origin_code: "75009", destination_code: dest, monitored: gps ? 1 : 0 });
// Any stop other than 82071 gets a fuller list of services, for the stop page.
const other = () => ({ services: [
  { no: "10", next: bus(5 * 60000 + 30000, "SEA", "DD", true, 1.3050, 103.8850, "75009"), next2: bus(19 * 60000, "SDA", "DD", true, 1.31, 103.87, "75009"), next3: null },
  { no: "31", next: bus(40000, "SDA", "DD", true, 1.3080, 103.8970, "52009"), next2: bus(13 * 60000, "SEA", "DD", true, 1.3200, 103.9100, "52009"), next3: bus(26 * 60000, "SEA", "SD", false, 0, 0, "52009") },
  { no: "134", next: bus(9 * 60000, "LSD", "SD", true, 1.3000, 103.8800, "80289"), next2: bus(21 * 60000, "SEA", "SD", true, 1.29, 103.87, "80289"), next3: null },
  { no: "197", next: bus(12 * 60000, "SEA", "DD", true, 1.3020, 103.8890, "28009"), next2: null, next3: null },
  { no: "43", next: bus(64 * 60000, "SEA", "SD", false, 0, 0, "65009"), next2: null, next3: null },
] });
const reply = (kind, id) => {
  if (id && id !== "82071") return other();
  const others = [{ no: "31", operator: "SBST", next: bus(6 * 60000, "SDA", "DD", true, 1.3032, 103.9035), subsequent: null, next2: null, next3: null }];
  if (kind === "none") return { services: others };
  const first = kind === "arriving" ? 40000 : kind === "late" ? 64 * 60000 : 7 * 60000 + 45000;
  const b1 = bus(first, "SEA", "DD", true, 1.3091, 103.9121), b2 = bus(first + 10 * 60000 + 35000, "SDA", "DD", true, 1.3141, 103.9338), b3 = bus(first + 23 * 60000 + 20000, "LSD", "SD", false, 0, 0);
  return { services: [{ no: "10", operator: "GAS", next: b1, subsequent: b2, next2: b2, next3: b3 }, ...others] };
};

// First and last buses: all day, or for "closed" bus 10's first bus two hours from now.
const hm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + String(m % 60).padStart(2, "0"); };
function firstlast(hours) {
  const open = "0545 2340 = = = =", sg = new Date(Date.now() + 8 * 3600000), now = sg.getUTCHours() * 60 + sg.getUTCMinutes();
  const home = hours === "closed" ? hm(now + 120) + " " + hm(now + 180) + " = = = =" : "0000 2400 = = = =";
  return { "82071": ["10 " + home, "31 " + "0000 2400 = = = ="], "82079": ["10 0000 2400 = = = =", "31 0000 2400 = = = =", "134 0000 2400 = = = =", "197 0000 2400 = = = =", "43 0000 2400 = = = =", "43e " + hm(now + 300) + " " + hm(now + 420) + " - - - -", "853M - - - - " + open.slice(0, 9)] };
}

const server = await serve();
const browser = await launch();
async function shot(name, { kind = "normal", status = 200, failAfter = 0, wait = 1800, width = 390, height = 844, full = true, mobile = true, hash = "", geo, saved, scroll = 0, hours = "open", type = "" } = {}) {
  // Chrome now and then refuses a new window while it is closing another: ask again.
  let context; for (let i = 0; !context; i++) try { context = await browser.createBrowserContext(); } catch (e) { if (i > 4) throw e; await new Promise(r => setTimeout(r, 300)); }
  const page = await context.newPage();
  await page.setBypassServiceWorker(true);
  await page.evaluateOnNewDocument(list => { try { localStorage.setItem("bus10.saved", JSON.stringify(list || [])); } catch (e) {} }, saved || []);
  if (geo) { await context.overridePermissions("http://127.0.0.1:8765", ["geolocation"]); await page.setGeolocation(geo); }
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setRequestInterception(true);
  let calls = 0;
  page.on("request", req => {
    const u = req.url();
    if (u.startsWith("http://127.0.0.1:8765/firstlast.json")) return req.respond({ status: 200, contentType: "application/json", body: JSON.stringify(firstlast(hours)) });
    if (u.startsWith("http://127.0.0.1:8765/")) return req.continue();
    if (u.includes("arrivelah")) return req.respond({ status: failAfter && ++calls > failAfter ? 503 : status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(reply(kind, new URL(u).searchParams.get("id"))) });
    if (u.includes("leaflet.min.js")) return req.respond({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/javascript", body: fs.readFileSync(LEAF + "leaflet.js") });
    if (u.includes("leaflet.min.css")) return req.respond({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "text/css", body: fs.readFileSync(LEAF + "leaflet.css") });
    if (u.startsWith("https://www.onemap.gov.sg/")) return req.respond({ status: 200, contentType: "image/png", body: TILE });
    return req.abort();
  });
  await page.goto(APP + hash, { waitUntil: "load" });
  await new Promise(r => setTimeout(r, wait));
  if (type) { await page.type("#q", type); await new Promise(r => setTimeout(r, 800)); }
  await page.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} }));
  if (scroll) { await page.evaluate(y => { document.getElementById("scroller").scrollTop = y; }, scroll); await new Promise(r => setTimeout(r, 300)); }
  // The app scrolls inside its own panel, so a full-length picture needs a window as tall as that panel.
  if (full) { const h = await page.evaluate(() => Math.max(innerHeight, document.getElementById("scroller").scrollHeight)); await page.setViewport({ width, height: h, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile }); await new Promise(r => setTimeout(r, 400)); }
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (errors.length) console.log(name, "errors", errors);
  await context.close();
}
const atHome = { latitude: 1.30745, longitude: 103.8953, accuracy: 25 };
const todo = [
  ["mobile", { full: false }],
  ["mobile-full"],
  ["mobile-320", { width: 320, height: 640 }],
  ["arriving-375", { kind: "arriving", width: 375, height: 812, full: false }],
  ["no-bus-390", { kind: "none", full: false }],
  ["offline-390", { status: 500, full: false }],
  ["over-an-hour-375", { kind: "late", width: 375, height: 812, full: false }],
  ["stale-390", { failAfter: 1, wait: 17500, full: false }],
  ["desktop", { width: 1440, height: 900, mobile: false, full: false }],
  ["nearby-390", { hash: "#near", geo: atHome, full: false }],
  ["nearby-full", { hash: "#near", geo: atHome }],
  ["nearby-saved-390", { hash: "#near", geo: atHome, saved: ["82079", "01012"], full: false }],
  ["stop-390", { hash: "#stop/82079", full: false }],
  ["stop-320", { hash: "#stop/82079", width: 320, height: 640, full: false }],
  ["bus-at-stop-390", { hash: "#stop/82079/31", full: false }],
  ["scrolled-390", { full: false, scroll: 520 }],
  ["not-running-390", { kind: "none", hours: "closed", full: false }],
  ["bus-search-390", { hash: "#near", geo: atHome, type: "10", full: false }],
  ["route-390", { hash: "#bus/10", geo: atHome, wait: 2500, full: false }],
  ["stop-full", { hash: "#stop/82079" }],
];
// Four at a time, so it takes seconds, not minutes.
await Promise.all(Array.from({ length: 4 }, async () => { for (let s; (s = todo.shift());) await shot(...s); }));
await browser.close();
server.close();
console.log("saved", fs.readdirSync(OUT).join(" "));
