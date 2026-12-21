// Drives the app in headless Chrome with a mocked live feed, checks each state, and takes phone-size screenshots.
import { APP, ROOT, HERE, LEAF, serve, launch } from "./serve.mjs";
import fs from "fs";
import zlib from "zlib";

const OUT = HERE + "/out";
fs.mkdirSync(OUT, { recursive: true });

// A plain dark 256 px tile with faint "roads", so the map has something to show offline.
function tilePng() {
  const W = 256, raw = Buffer.alloc((W * 3 + 1) * W);
  for (let y = 0; y < W; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const road = (x % 64 < 3) || (y % 80 < 3) || Math.abs(x - y) < 2;
      const v = road ? 52 : 22, o = y * (W * 3 + 1) + 1 + x * 3;
      raw[o] = v; raw[o + 1] = v; raw[o + 2] = v + 3;
    }
  }
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 0xff] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const TILE = tilePng();

const iso = ms => { const d = new Date(ms + 8 * 3600000); return d.toISOString().slice(0, 19) + "+08:00"; };
const bus = (inMs, load, type, gps, lat, lng) => ({ time: iso(Date.now() + inMs), duration_ms: inMs, lat, lng, load, feature: "WAB", type, visit_number: 1, origin_code: "75009", destination_code: "16009", monitored: gps ? 1 : 0 });
const reply = kind => {
  if (kind === "empty") return { services: [] };
  const others = [{ no: "31", operator: "SBST", next: bus(6 * 60000, "SDA", "DD", true, 1.3032, 103.9035), subsequent: null, next2: null, next3: null }];
  if (kind === "none") return { services: others };
  const first = kind === "arriving" ? 40000 : 4 * 60000 + 12000;
  const b1 = bus(first, "SEA", "DD", true, 1.3091, 103.9121), b2 = bus(16 * 60000 + 40000, "SDA", "DD", true, 1.3141, 103.9338), b3 = bus(31 * 60000 + 5000, "SEA", "SD", false, 0, 0);
  // next2 before next on purpose in "unsorted": the app must sort by time
  return { services: [{ no: "10", operator: "GAS", ...(kind === "unsorted" ? { next: b2, subsequent: b1, next2: b1, next3: b3 } : { next: b1, subsequent: b2, next2: b2, next3: b3 }) }, ...others] };
};

const server = await serve();
const browser = await launch();
const results = [];
let failures = 0;
const check = (name, ok, got) => { results.push((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  got: " + JSON.stringify(got))); if (!ok) failures++; };
const secs = t => { const p = t.split(":").map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };

async function run(kind, { status = 200, shot = true, extra } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.setRequestInterception(true);
  let feedCalls = 0;
  page.on("request", req => {
    const u = req.url();
    if (u.startsWith("http://127.0.0.1:8765/")) return req.continue();
    if (u.startsWith("https://arrivelah2.busrouter.sg/")) { feedCalls++; return req.respond({ status, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: status === 200 ? JSON.stringify(reply(kind)) : "Internal Server Error" }); }
    if (u.includes("leaflet.min.js")) return req.respond({ status: 200, contentType: "application/javascript", body: fs.readFileSync(LEAF + "leaflet.js") });
    if (u.includes("leaflet.min.css")) return req.respond({ status: 200, contentType: "text/css", body: fs.readFileSync(LEAF + "leaflet.css") });
    if (u.startsWith("https://www.onemap.gov.sg/")) return req.respond({ status: 200, contentType: "image/png", body: TILE });
    return req.abort();
  });
  await page.goto(APP, { waitUntil: "load" });
  await new Promise(r => setTimeout(r, 1500));
  const read = () => page.evaluate(() => Object.fromEntries(["heroLbl", "heroTime", "heroSub", "heroChips", "t2", "m2", "t3", "m3", "fresh", "mapnote", "ticks"].map(id => [id, document.getElementById(id).textContent.trim()]).concat([["dot", document.getElementById("dot").className], ["marks", [...document.querySelectorAll(".mark:not([hidden])")].map(t => t.textContent)], ["markX", [...document.querySelectorAll(".mark:not([hidden])")].map(t => t.getBoundingClientRect().left)], ["ring", document.getElementById("ring").className], ["bigFont", getComputedStyle(document.getElementById("heroTime")).fontSize], ["pins", document.querySelectorAll(".leaflet-marker-icon").length], ["tiles", [...document.querySelectorAll(".leaflet-tile-loaded")].map(t => t.src)], ["scrollW", document.documentElement.scrollWidth]])));
  const a = await read();
  if (shot) await page.screenshot({ path: `${OUT}/${kind}${status === 200 ? "" : "-" + status}.png`, fullPage: true });
  const res = { a, errors, feedCalls, page };
  if (extra) await extra(res, read);
  await page.close();
  return res;
}

// 1. Normal: 3 buses ahead
{
  const { a, errors } = await run("normal", { extra: async ({ page }, read) => {
    const t0 = secs((await read()).heroTime);
    await new Promise(r => setTimeout(r, 3100));
    const t1 = secs((await read()).heroTime);
    check("normal: countdown ticks down by about 3 s", t0 - t1 >= 2 && t0 - t1 <= 4, [t0, t1]);
  } });
  check("normal: no script errors", errors.length === 0, errors);
  check("normal: label", a.heroLbl === "Next bus in", a.heroLbl);
  check("normal: hero about 4:1x", Math.abs(secs(a.heroTime) - 252) <= 3, a.heroTime);
  check("normal: bus after next about 16:3x", Math.abs(secs(a.t2) - 1000) <= 3, a.t2);
  check("normal: third bus about 31:0x", Math.abs(secs(a.t3) - 1865) <= 3, a.t3);
  check("normal: chips", a.heroChips.includes("Seats free") && a.heroChips.includes("Double deck") && a.heroChips.includes("Live GPS"), a.heroChips);
  check("normal: 2nd bus details say Standing", a.m2.includes("Standing") && a.m2.includes("GPS"), a.m2);
  check("normal: 3rd bus says Scheduled", a.m3.includes("Scheduled") && a.m3.includes("Single deck"), a.m3);
  check("normal: distance shown", /km from the stop/.test(a.heroSub), a.heroSub);
  check("normal: line ticks are round numbers", /^Now(15|10|20)/.test(a.ticks), a.ticks);
  check("normal: live status", a.fresh.startsWith("Live, updated") && a.dot.includes("ok"), [a.fresh, a.dot]);
  check("normal: approach line has buses 1 2 3 in order, left to right", a.marks.join("") === "123" && a.markX[0] < a.markX[1] && a.markX[1] < a.markX[2], [a.marks, a.markX]);
  check("normal: map has stop + 2 buses with positions", a.pins === 3, a.pins);
  check("normal: map tiles load from OneMap (keyless)", a.tiles.length > 0 && a.tiles.every(u => u.startsWith("https://www.onemap.gov.sg/maps/tiles/Night/")), a.tiles.slice(0, 2));
  check("normal: no sideways scroll at 390 px", a.scrollW <= 390, a.scrollW);
}
// 2. Unsorted reply: still the soonest first
{
  const { a } = await run("unsorted", { shot: false });
  check("unsorted: hero is the soonest bus", Math.abs(secs(a.heroTime) - 252) <= 3, a.heroTime);
  check("unsorted: bus after next is the later one", Math.abs(secs(a.t2) - 1000) <= 3, a.t2);
}
// 3. Arriving
{
  const { a } = await run("arriving");
  check("arriving: label Next bus", a.heroLbl === "Next bus", a.heroLbl);
  check("arriving: Now", a.heroTime === "Now", a.heroTime);
}
// 4. No bus 10 in the reply
{
  const { a, errors } = await run("none");
  check("none: no errors", errors.length === 0, errors);
  check("none: hero None", a.heroTime === "None" && a.heroSub === "No bus 10 times right now", [a.heroTime, a.heroSub]);
  check("none: cards dashed", a.t2 === "-" && a.t3 === "-", [a.t2, a.t3]);
  check("none: no markers, empty ring", a.marks.length === 0 && a.ring.includes("empty"), [a.marks, a.ring]);
}
// 5. Empty list
{
  const { a } = await run("empty", { shot: false });
  check("empty: hero None", a.heroTime === "None", a.heroTime);
}
// 6. Feed down
{
  const { a, errors, feedCalls } = await run("normal", { status: 500 });
  check("down: says it can't reach the feed", a.fresh.startsWith("Can't reach") && a.dot.includes("bad"), [a.fresh, a.dot]);
  check("down: hero says Offline", a.heroTime === "Offline", a.heroTime);
  check("down: tried the feed", feedCalls >= 1, feedCalls);
  check("down: no script errors (the 500 itself is expected)", errors.filter(e => !/status of 500/.test(e)).length === 0, errors);
}

await browser.close();
server.close();
console.log(results.join("\n"));
console.log(failures ? failures + " FAILED" : "ALL PASSED");
process.exit(failures ? 1 : 0);
