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
const bus = (inMs, load, type, gps, lat, lng) => ({ time: iso(Date.now() + inMs), duration_ms: inMs, lat, lng, load, feature: "WAB", type, visit_number: 1, origin_code: "75009", destination_code: "16009", monitored: gps ? 1 : 0 });
const reply = kind => {
  const others = [{ no: "31", operator: "SBST", next: bus(6 * 60000, "SDA", "DD", true, 1.3032, 103.9035), subsequent: null, next2: null, next3: null }];
  if (kind === "none") return { services: others };
  const first = kind === "arriving" ? 40000 : kind === "late" ? 64 * 60000 : 7 * 60000 + 45000;
  const b1 = bus(first, "SEA", "DD", true, 1.3091, 103.9121), b2 = bus(first + 10 * 60000 + 35000, "SDA", "DD", true, 1.3141, 103.9338), b3 = bus(first + 23 * 60000 + 20000, "LSD", "SD", false, 0, 0);
  return { services: [{ no: "10", operator: "GAS", next: b1, subsequent: b2, next2: b2, next3: b3 }, ...others] };
};

const server = await serve();
const browser = await launch();
async function shot(name, { kind = "normal", status = 200, failAfter = 0, wait = 1800, width = 390, height = 844, full = true, mobile = true } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setRequestInterception(true);
  let calls = 0;
  page.on("request", req => {
    const u = req.url();
    if (u.startsWith("http://127.0.0.1:8765/")) return req.continue();
    if (u.includes("arrivelah")) return req.respond({ status: failAfter && ++calls > failAfter ? 503 : status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(reply(kind)) });
    if (u.includes("leaflet.min.js")) return req.respond({ status: 200, contentType: "application/javascript", body: fs.readFileSync(LEAF + "leaflet.js") });
    if (u.includes("leaflet.min.css")) return req.respond({ status: 200, contentType: "text/css", body: fs.readFileSync(LEAF + "leaflet.css") });
    if (u.startsWith("https://www.onemap.gov.sg/")) return req.respond({ status: 200, contentType: "image/png", body: TILE });
    return req.abort();
  });
  await page.goto(APP, { waitUntil: "load" });
  await new Promise(r => setTimeout(r, wait));
  await page.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} }));
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  if (errors.length) console.log(name, "errors", errors);
  await page.close();
}
await shot("mobile", { full: false });
await shot("mobile-full");
await shot("mobile-320", { width: 320, height: 640 });
await shot("arriving-375", { kind: "arriving", width: 375, height: 812, full: false });
await shot("no-bus-390", { kind: "none", full: false });
await shot("offline-390", { status: 500, full: false });
await shot("over-an-hour-375", { kind: "late", width: 375, height: 812, full: false });
await shot("stale-390", { failAfter: 1, wait: 17500, full: false });
await shot("desktop", { width: 1440, height: 900, mobile: false, full: false });
await browser.close();
server.close();
console.log("saved", fs.readdirSync(OUT).join(" "));
