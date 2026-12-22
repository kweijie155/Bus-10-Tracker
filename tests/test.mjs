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
const bus = (inMs, load, type, gps, lat, lng, dest = "16009") => ({ time: iso(Date.now() + inMs), duration_ms: inMs, lat, lng, load, feature: "WAB", type, visit_number: 1, origin_code: "75009", destination_code: dest, monitored: gps ? 1 : 0 });
// Stop 82079 (across the road) has four services, listed out of order on purpose: the app must sort them by number.
const NEXT = 82079;
const other = () => ({ services: [
  { no: "197", operator: "SBST", next: bus(8 * 60000, "SDA", "DD", true, 1.3020, 103.8890, "28009"), subsequent: null, next2: null, next3: null },
  { no: "31", operator: "SBST", next: bus(3 * 60000 + 20000, "SEA", "DD", true, 1.3110, 103.9010, "52009"), subsequent: bus(14 * 60000, "SDA", "DD", true, 1.3200, 103.9100, "52009"), next2: bus(14 * 60000, "SDA", "DD", true, 1.3200, 103.9100, "52009"), next3: bus(27 * 60000, "LSD", "SD", false, 0, 0, "52009") },
  { no: "134", operator: "SBST", next: bus(11 * 60000, "SEA", "SD", true, 1.3000, 103.8800, "80289"), subsequent: null, next2: null, next3: null },
  { no: "10", operator: "GAS", next: bus(6 * 60000, "SEA", "DD", true, 1.3050, 103.8850, "75009"), subsequent: null, next2: null, next3: null },
] });
const reply = (kind, id = "82071") => {
  if (id !== "82071") return other();
  if (kind === "empty") return { services: [] };
  const others = [{ no: "31", operator: "SBST", next: bus(6 * 60000, "SDA", "DD", true, 1.3032, 103.9035), subsequent: null, next2: null, next3: null }];
  if (kind === "none") return { services: others };
  const first = kind === "arriving" ? 40000 : 4 * 60000 + 12000;
  // "midway": the only tracked bus is halfway along a 1.7 km straight stretch, 850 m from any point of the simplified route shape
  const b1 = kind === "midway" ? bus(first, "SEA", "DD", true, 1.34092, 103.94747) : bus(first, "SEA", "DD", true, 1.3091, 103.9121), b2 = kind === "midway" ? bus(16 * 60000 + 40000, "SDA", "DD", false, 0, 0) : bus(16 * 60000 + 40000, "SDA", "DD", true, 1.3141, 103.9338), b3 = bus(31 * 60000 + 5000, "SEA", "SD", false, 0, 0);
  // next2 before next on purpose in "unsorted": the app must sort by time
  return { services: [{ no: "10", operator: "GAS", ...(kind === "unsorted" ? { next: b2, subsequent: b1, next2: b1, next3: b3 } : { next: b1, subsequent: b2, next2: b2, next3: b3 }) }, ...others] };
};

// First and last buses: every bus runs all day, so results don't depend on the time of day, except "closed",
// where bus 10's first bus is two hours from now.
const hm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + String(m % 60).padStart(2, "0"); };
function firstlast(hours) {
  const open = "0000 2400 = = = =", sg = new Date(Date.now() + 8 * 3600000), now = sg.getUTCHours() * 60 + sg.getUTCMinutes();
  const home = hours === "closed" ? hm(now + 120) + " " + hm(now + 180) + " = = = =" : open;
  return { "82071": ["10 " + home, "31 " + open], "82079": ["10 " + open, "31 " + open, "134 " + open, "197 " + open, "43 " + open] };
}

const server = await serve();
const browser = await launch();
const results = [];
let failures = 0;
const check = (name, ok, got) => { results.push((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  got: " + JSON.stringify(got))); if (!ok) failures++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const secs = t => { const p = t.split(":").map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };

// The app scrolls inside its own panel (so the scroll bar can be hidden), so a full-length picture means a taller window.
async function snap(page, path) {
  const h = await page.evaluate(() => Math.max(innerHeight, document.getElementById("scroller").scrollHeight));
  await page.setViewport({ width: 390, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await new Promise(r => setTimeout(r, 300));
  await page.screenshot({ path });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await new Promise(r => setTimeout(r, 200));
}
async function run(kind, { status = 200, shot = true, extra, hash = "", geo, deny = false, slowHome = false, hours = "open" } = {}) {
  const context = await browser.createBrowserContext();   // each run starts like a fresh phone: no saved stops or kept times
  const page = await context.newPage();
  await page.setBypassServiceWorker(true);                  // the offline copy has its own test below
  if (geo) { await context.overridePermissions("http://127.0.0.1:8765", ["geolocation"]); await page.setGeolocation(geo); }
  if (deny) await page.evaluateOnNewDocument(() => { navigator.geolocation.getCurrentPosition = (ok, no) => setTimeout(() => no({ code: 1, message: "User denied" }), 50); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.setRequestInterception(true);
  let feedCalls = 0;
  const feed = { status };
  page.on("request", req => {
    const u = req.url();
    if (u.startsWith("http://127.0.0.1:8765/firstlast.json")) return req.respond({ status: 200, contentType: "application/json", body: JSON.stringify(firstlast(hours)) });
    if (u.startsWith("http://127.0.0.1:8765/")) return req.continue();
    if (u.startsWith("https://arrivelah2.busrouter.sg/")) {
      feedCalls++;
      const id = new URL(u).searchParams.get("id"), send = () => req.respond({ status: feed.status, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: feed.status === 200 ? JSON.stringify(reply(kind, id)) : "Internal Server Error" }).catch(() => {});
      return slowHome && id === "82071" ? setTimeout(send, 1500) : send();
    }
    if (u.includes("leaflet.min.js")) return req.respond({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/javascript", body: fs.readFileSync(LEAF + "leaflet.js") });
    if (u.includes("leaflet.min.css")) return req.respond({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "text/css", body: fs.readFileSync(LEAF + "leaflet.css") });
    if (u.startsWith("https://www.onemap.gov.sg/")) return req.respond({ status: 200, contentType: "image/png", body: TILE });
    return req.abort();
  });
  await page.goto(APP + hash, { waitUntil: "load" });
  await new Promise(r => setTimeout(r, 1500));
  const read = () => page.evaluate(() => Object.fromEntries(["heroLbl", "heroTime", "heroSub", "heroChips", "t2", "m2", "t3", "m3", "fresh", "mapnote", "ticks", "hoursT"].map(id => [id, document.getElementById(id).textContent.trim()]).concat([["dot", document.getElementById("dot").className], ["marks", [...document.querySelectorAll(".mark:not([hidden])")].map(t => t.textContent)], ["markX", [...document.querySelectorAll(".mark:not([hidden])")].map(t => t.getBoundingClientRect().left)], ["ring", document.getElementById("ring").className], ["bigFont", getComputedStyle(document.getElementById("heroTime")).fontSize], ["pins", document.querySelectorAll(".leaflet-marker-icon").length], ["tiles", [...document.querySelectorAll(".leaflet-tile-loaded")].map(t => t.src)], ["line", document.querySelectorAll(".leaflet-overlay-pane path").length], ["scrollW", (() => { const sc = document.getElementById("scroller"); return Math.max(document.documentElement.scrollWidth, innerWidth + sc.scrollWidth - sc.clientWidth); })()]])));
  const a = await read();
  if (shot) await snap(page, `${OUT}/${kind}${status === 200 ? "" : "-" + status}${hash ? "-" + hash.replace(/\W+/g, "-") : ""}.png`);
  const res = { a, errors, feedCalls, page, feed };
  if (extra) await extra(res, read);
  await context.close();
  return res;
}

// 1. Normal: 3 buses ahead
{
  const { a, errors } = await run("normal", { extra: async ({ page }, read) => {
    const t0 = secs((await read()).heroTime);
    await new Promise(r => setTimeout(r, 3100));
    const t1 = secs((await read()).heroTime);
    check("normal: countdown ticks down by about 3 s", t0 - t1 >= 2 && t0 - t1 <= 4, [t0, t1]);
    const bar = await page.evaluate(() => { const sc = document.getElementById("scroller"), v = document.getElementById("viewHome").getBoundingClientRect(); return { page: document.scrollingElement.scrollHeight <= innerHeight, off: sc.getBoundingClientRect().right - innerWidth, none: getComputedStyle(sc).scrollbarWidth, fits: v.right <= innerWidth + 0.5 && v.left >= -0.5, long: sc.scrollHeight > sc.clientHeight }; });
    check("scroll bar: hidden - the page scrolls inside a panel whose bar sits off screen", bar.page && bar.off >= 20 && bar.none === "none" && bar.fits && bar.long, bar);
    await page.evaluate(() => { document.getElementById("scroller").scrollTop = 500; }); await wait(200);
    const top = await page.evaluate(() => ({ y: document.querySelector("#viewHome .top").getBoundingClientRect().top, cls: document.getElementById("scroller").className }));
    check("header: stays at the top when scrolled, with a blurred backing", Math.abs(top.y) < 1 && /scrolled/.test(top.cls), top);
    await page.click("#tabHome"); await wait(900);
    check("tapping the open tab scrolls back to the top", (await page.evaluate(() => document.getElementById("scroller").scrollTop)) === 0, await page.evaluate(() => document.getElementById("scroller").scrollTop));
    const sr = await page.evaluate(() => document.getElementById("heroSr").textContent);
    check("VoiceOver: the countdown is read as words, not a clock time", /^Bus 10 in 4 minutes \d+ seconds, at about \d/.test(sr), sr);
    const pip = await page.evaluate(() => document.querySelector("#heroChips .pips").className);
    check("crowding bars are coloured by how full the bus is", /SEA/.test(pip), pip);
    await page.evaluate(() => { document.getElementById("scroller").scrollTop = 0; });
    await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: true }); await wait(400);
    const side = await page.evaluate(() => [document.getElementById("heroTime").getBoundingClientRect().bottom, document.querySelector(".tabs").getBoundingClientRect().top]);
    check("phone sideways: the countdown stays in view above the tabs", side[0] < side[1], side);
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await wait(300);
    // Home Screen app on iPhone laid out 62 px shorter than the screen: the tabs must still sit on the real bottom
    await page.evaluate(() => { Object.defineProperty(navigator, "standalone", { get: () => true, configurable: true }); Object.defineProperty(screen, "height", { get: () => 844, configurable: true }); Object.defineProperty(screen, "width", { get: () => 390, configurable: true }); });
    const cdp = await page.createCDPSession(), inset = (top, bottom) => cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom } });
    await inset(62, 34); await page.setViewport({ width: 390, height: 782, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await wait(300);
    const gapFix = await page.evaluate(() => [document.documentElement.className, document.body.getBoundingClientRect().height, getComputedStyle(document.querySelector(".tabs")).paddingBottom, document.querySelector(".tabs").getBoundingClientRect().bottom]);
    check("Home Screen app: page sized with 100vh, and no home bar room under the tabs while the page is short", /standalone/.test(gapFix[0]) && /short/.test(gapFix[0]) && gapFix[2] === "4px" && gapFix[3] === 782, gapFix);
    // The same 62 px, but as a solid status bar above the page (how the owner's app runs now): the page does reach the bottom, so the home bar needs its room
    for (const bottom of [34, 0]) {
      await inset(0, bottom); await page.evaluate(() => dispatchEvent(new Event("resize"))); await wait(200);
      const bar = await page.evaluate(() => [document.documentElement.className, document.querySelector(".tabs").getBoundingClientRect().height, parseFloat(getComputedStyle(document.querySelector("#viewHome")).paddingBottom)]);
      check(`Home Screen app under a solid status bar (home bar reported as ${bottom}): the tabs are 76 px tall, and pages end above them`, /homebar/.test(bar[0]) && !/short/.test(bar[0]) && Math.abs(bar[1] - 76) <= 1 && bar[2] >= bar[1] + 20, bar);
    }
    await page.evaluate(() => { Object.defineProperty(navigator, "standalone", { get: () => false, configurable: true }); }); await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await wait(300);
    check("in the browser the tabs stay at the bottom as before", await page.evaluate(() => document.querySelector(".tabs").getBoundingClientRect().bottom) === 844, null);
  } });
  check("normal: no script errors", errors.length === 0, errors);
  check("normal: label", a.heroLbl === "Next bus in", a.heroLbl);
  check("normal: hero about 4:1x", Math.abs(secs(a.heroTime) - 252) <= 3, a.heroTime);
  check("normal: bus after next about 16:3x", Math.abs(secs(a.t2) - 1000) <= 3, a.t2);
  check("normal: third bus about 31:0x", Math.abs(secs(a.t3) - 1865) <= 3, a.t3);
  check("normal: chips", a.heroChips.includes("Seats free") && a.heroChips.includes("Double deck") && a.heroChips.includes("Live GPS"), a.heroChips);
  check("normal: 2nd bus details say Standing and how many stops away", a.m2.includes("Standing") && a.m2.includes("14 stops away"), a.m2);
  check("normal: 3rd bus says Scheduled", a.m3.includes("Scheduled") && a.m3.includes("Single deck"), a.m3);
  check("normal: says how many stops away the bus is", /· 7 stops away$/.test(a.heroSub), a.heroSub);
  check("normal: today's first and last bus", /^(Today: first bus 12:00\sAM, last bus 12:00\sAM|Last bus at 12:00\sAM)$/i.test(a.hoursT), a.hoursT);
  check("normal: map draws the route from the buses to the stop", a.line === 1, a.line);
  check("normal: line ticks are round numbers", /^Now(15|10|20)/.test(a.ticks), a.ticks);
  check("normal: live status", a.fresh.startsWith("Live, updated") && a.dot.includes("ok"), [a.fresh, a.dot]);
  check("normal: approach line has buses 1 2 3 in order, left to right", a.marks.join("") === "123" && a.markX[0] < a.markX[1] && a.markX[1] < a.markX[2], [a.marks, a.markX]);
  check("normal: map has stop + 2 buses with positions", a.pins === 3, a.pins);
  check("normal: map tiles load from OneMap (keyless)", a.tiles.length > 0 && a.tiles.every(u => u.startsWith("https://www.onemap.gov.sg/maps/tiles/Night/")), a.tiles.slice(0, 2));
  check("normal: no sideways scroll at 390 px", a.scrollW <= 390, a.scrollW);
}
{
  const { a } = await run("midway", { shot: false });
  check("route line: drawn for a bus in the middle of a long straight stretch", a.line === 1 && /· 32 stops away$/.test(a.heroSub), [a.line, a.heroSub]);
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
{
  await run("none", { shot: false, extra: async ({ page }) => {
    const hid = await page.evaluate(() => [".cards", ".approach"].map(q => getComputedStyle(document.querySelector("#viewHome " + q)).display));
    check("none: empty cards and line are hidden, the ring says it once", hid.join() === "none,none", hid);
  } });
}
{
  const { a } = await run("none", { hours: "closed" });
  check("not running: says so, with the next first bus", a.heroTime === "Not running" && /^First bus (at|tomorrow at) \d/.test(a.heroSub), [a.heroTime, a.heroSub]);
}
// 5. Empty list
{
  const { a } = await run("empty", { shot: false });
  check("empty: hero None", a.heroTime === "None", a.heroTime);
}
// 6. Feed down
{
  await run("normal", { shot: false, extra: async ({ page, feed }) => {
    feed.status = 500;
    await page.reload({ waitUntil: "load" }); await wait(2500);
    const k = await page.evaluate(() => [document.getElementById("heroLbl").textContent, document.getElementById("heroTime").textContent, document.getElementById("fresh").textContent, !!document.querySelector(".hero.old")]);
    check("feed drops: the last times show greyed as Last known", k[0].startsWith("Last known") && /^\d+:\d\d$/.test(k[1]) && k[2].startsWith("Offline") && k[3], k);
  } });
}
{
  const { a, errors, feedCalls } = await run("normal", { status: 500 });
  check("down: says it can't reach the feed", a.fresh.startsWith("Can't reach") && a.dot.includes("bad"), [a.fresh, a.dot]);
  check("down: hero says Offline", a.heroTime === "Offline", a.heroTime);
  check("down: tried the feed", feedCalls >= 1, feedCalls);
  check("down: no script errors (the 500 itself is expected)", errors.filter(e => !/status of 500/.test(e)).length === 0, errors);
}

// Reads the Nearby list and the stop page.
const readNear = page => page.evaluate(() => ({
  rows: [...document.querySelectorAll("#nearList a")].map(a => ({ href: a.getAttribute("href"), name: a.querySelector(".rt b").textContent, d: (a.querySelector(".rd b") || {}).textContent || "" })),
  note: document.getElementById("nearNote").textContent, sub: document.getElementById("nearSub").textContent,
  tab: document.getElementById("tabNear").getAttribute("aria-current"), shown: !document.getElementById("viewNear").hidden, scrollW: (() => { const sc = document.getElementById("scroller"); return Math.max(document.documentElement.scrollWidth, innerWidth + sc.scrollWidth - sc.clientWidth); })(),
}));
const readStop = page => page.evaluate(() => ({
  name: document.getElementById("sName").textContent, fresh: document.getElementById("sFresh").textContent,
  rows: [...document.querySelectorAll("#svcList a")].map(a => ({ no: a.querySelector(".badge").textContent, dest: a.querySelector(".rt b").textContent, next: a.querySelector(".next").textContent, later: a.querySelector(".later").textContent, href: a.getAttribute("href") })),
  scrollW: (() => { const sc = document.getElementById("scroller"); return Math.max(document.documentElement.scrollWidth, innerWidth + sc.scrollWidth - sc.clientWidth); })(),
}));
const readHead = page => page.evaluate(() => ({ hash: location.hash, plate: document.getElementById("plate").textContent, name: document.getElementById("tName").textContent, sub: document.getElementById("tSub").textContent, back: document.getElementById("back").hidden ? null : document.getElementById("back").getAttribute("href"), tab: document.getElementById("tabHome").getAttribute("aria-current") }));
const meters = t => t.endsWith(" km") ? parseFloat(t) * 1000 : parseFloat(t);

// 7. Nearby, standing at the home stop
{
  const { errors, feedCalls } = await run("normal", { hash: "#near", geo: { latitude: 1.30726, longitude: 103.89545, accuracy: 20 }, extra: async ({ page }) => {
    const n = await readNear(page);
    check("nearby: the stop you're at comes first, then the one across the road", n.rows[0]?.href === "#stop/82071" && n.rows[1]?.href === "#stop/" + NEXT, n.rows.slice(0, 2));
    check("nearby: 15 stops, closest first", n.rows.length === 15 && n.rows.every((r, i) => i === 0 || meters(r.d) >= meters(n.rows[i - 1].d)), n.rows.map(r => r.d));
    check("nearby: Nearby tab is marked as open", n.tab === "page" && n.shown, [n.tab, n.shown]);
    check("nearby: no sideways scroll at 390 px", n.scrollW <= 390, n.scrollW);
    check("nearby: the Bus 10 stop is marked Your stop", (await page.evaluate(() => (document.querySelector('#nearList a[href="#stop/82071"] .tag') || {}).textContent)) === "Your stop");
    await page.evaluate(() => { window.asks = 0; const g = navigator.geolocation, f = g.getCurrentPosition.bind(g); g.getCurrentPosition = (...a) => { window.asks++; return f(...a); }; location.hash = "#stop/" + 82079; });
    await wait(500); await page.evaluate(() => { location.hash = "#near"; }); await wait(500);
    check("nearby: location is not asked again on every visit", (await page.evaluate(() => window.asks)) === 0 && (await readNear(page)).rows.length === 15, await page.evaluate(() => window.asks));
    await page.type("#q", "dunman");
    const s = await readNear(page);
    check("nearby: search narrows to matching stops", s.rows.length > 0 && s.rows.length < 15 && s.rows.some(r => r.name === "Questa @ Dunman"), s.rows.slice(0, 3));
    await page.evaluate(() => { const q = document.getElementById("q"); q.value = ""; }); await page.type("#q", "10"); await wait(600);
    const hit = await page.evaluate(() => [...document.querySelectorAll("#busList a")].map(a => [a.getAttribute("href"), a.querySelector(".rt span").textContent]));
    check("bus search: typing 10 finds bus 10 first, with your closest stop on it", hit[0] && hit[0][0] === "#bus/10" && /^Closest stop: Opp Tg Katong Girls' Sch, \d+ m$/.test(hit[0][1]), hit.slice(0, 2));
    await page.click('#busList a[href="#bus/10"]'); await wait(700);
    const rv = await page.evaluate(() => ({ name: document.getElementById("rName").textContent, n: document.querySelectorAll("#rList a").length, me: (document.querySelector("#rList a.me") || {}).href || "", y: (document.querySelector("#rList a.me") || document.body).getBoundingClientRect().top }));
    check("route: bus 10 towards Kent Ridge, your stop marked closest and scrolled into view", rv.name === "To Kent Ridge Ter" && rv.n > 60 && rv.me.endsWith("#stop/82071/10") && rv.y > 80 && rv.y < 700, rv);
    await page.click("#rDirs button:nth-child(2)"); await wait(300);
    check("route: the switch shows the other direction", (await page.evaluate(() => document.getElementById("rName").textContent)) === "To Tampines Int", await page.evaluate(() => document.getElementById("rName").textContent));
    await page.click("#rDirs button:nth-child(1)"); await wait(300);
    await page.click('#rList a[href="#stop/82071/10"]'); await wait(800);
    const rb = await page.evaluate(() => [location.hash, document.getElementById("back").getAttribute("href"), document.getElementById("plate").textContent]);
    check("route: a stop opens bus 10's ring view there, with a way back to the route", rb[0] === "#stop/82071/10" && rb[1] === "#bus/10" && rb[2] === "10", rb);
    await page.click("#back"); await wait(700);
    check("route: back returns to the route", (await page.evaluate(() => location.hash)) === "#bus/10", await page.evaluate(() => location.hash));
  } });
  check("nearby: no script errors", errors.length === 0, errors);
  check("nearby: no bus feed calls while only the list is open", feedCalls === 0, feedCalls);
}
// 8. Nearby with location turned off
{
  await run("normal", { hash: "#near", deny: true, extra: async ({ page }) => {
    const n = await readNear(page);
    check("no location: says location is off and offers search", /Location is off/.test(n.note) && n.rows.length === 0, [n.note, n.rows.length]);
    await page.type("#q", "tg katong girls");
    const s = await readNear(page);
    check("no location: search still finds both stops", s.rows.some(r => r.href === "#stop/82071") && s.rows.some(r => r.href === "#stop/" + NEXT), s.rows);
  } });
}
// 9. A stop, then a bus at it, then back to Bus 10
{
  const { errors } = await run("normal", { hash: "#stop/" + NEXT, slowHome: true, extra: async ({ page }) => {
    const s = await readStop(page);
    check("stop: shows the stop's name and live status", s.name === "Tg Katong Girls' Sch" && s.fresh.startsWith("Live"), [s.name, s.fresh]);
    check("stop: every bus, in number order", s.rows.map(r => r.no).join(",") === "10,31,134,197", s.rows.map(r => r.no));
    const r31 = s.rows.find(r => r.no === "31") || {};
    check("stop: bus 31 says where it goes and when", r31.dest === "To Toa Payoh Int" && /^3\s*min$/.test(r31.next) && /^then 1[34] · 2[67] min$/.test(r31.later), r31);
    check("stop: no sideways scroll at 390 px", s.scrollW <= 390, s.scrollW);
    const oth = await page.evaluate(() => [...document.querySelectorAll("#otherList a")].map(a => a.innerText.replace(/\s+/g, " ").trim()));
    check("stop: buses with no live times are listed under Other buses here", oth.length === 1 && /^43 .*No live times right now$/.test(oth[0]), oth);
    await page.click('#svcList a[href$="/31"]');
    await wait(400);
    const h = await readHead(page), t = await page.evaluate(() => document.getElementById("heroTime").textContent);
    check("bus at a stop: opens the ring view for bus 31 at once", h.hash === "#stop/" + NEXT + "/31" && h.plate === "31" && Math.abs(secs(t) - 200) <= 4, [h, t]);
    check("bus at a stop: header names the stop and where the bus goes, with a way back", h.name === "Tg Katong Girls' Sch" && h.sub === "To Toa Payoh Int · stop " + NEXT && h.back === "#stop/" + NEXT, h);
    await wait(800);
    const pins = await page.evaluate(() => [...document.querySelectorAll(".leaflet-marker-icon")].map(e => e.textContent));
    check("bus at a stop: map shows this stop and the two tracked buses", pins.join(",") === "This stop,1,2", pins);
    const len = await page.evaluate(() => history.length);
    await page.click("#back"); await wait(600);
    const bk = await page.evaluate(() => [location.hash, history.length, !document.getElementById("viewStop").hidden, document.querySelectorAll("#svcList a").length]);
    check("back: returns to the stop without piling up history", bk[0] === "#stop/" + NEXT && bk[1] === len && bk[2] && bk[3] === 4, [len, bk]);
    await page.click('#svcList a[href$="/31"]'); await wait(600);
    await page.click("#tabHome");
    await wait(300);
    const early = await page.evaluate(() => [document.getElementById("plate").textContent, document.getElementById("heroTime").textContent, document.getElementById("fresh").textContent]);
    check("back to Bus 10: never shows the other stop's times while loading", early[0] === "10" && early[1] === "-" && early[2] === "Getting live times", early);
    await wait(2000);
    const home = await page.evaluate(() => [document.getElementById("heroTime").textContent, document.getElementById("tName").textContent, document.getElementById("back").hidden]);
    check("back to Bus 10: bus 10 at the home stop again", Math.abs(secs(home[0]) - 252) <= 6 && home[1] === "Opp Tg Katong Girls' Sch" && home[2], home);
    await page.click("#tabNear");
    await wait(300);
    check("Nearby tab: returns to the bus you had open there", (await readHead(page)).hash === "#stop/" + NEXT + "/31", await readHead(page));
  } });
  check("stop and bus views: no script errors", errors.length === 0, errors);
}
// 10. Opening a link straight to a bus at a stop
{
  await run("normal", { hash: "#stop/" + NEXT + "/31", shot: false, extra: async ({ page }) => {
    const h = await readHead(page);
    check("link to a bus: opens with the right stop and bus", h.plate === "31" && h.name === "Tg Katong Girls' Sch" && h.tab === null, h);
  } });
}

// 11. Saved stops: star a stop, find it under Saved, keep it after reopening, remove it
{
  const { errors } = await run("normal", { hash: "#stop/" + NEXT, deny: true, shot: false, extra: async ({ page }) => {
    const star = () => page.evaluate(() => [document.getElementById("star").getAttribute("aria-pressed"), document.getElementById("star").getAttribute("aria-label")]);
    const savedRows = () => page.evaluate(() => ({ rows: [...document.querySelectorAll("#savedList a")].map(a => a.getAttribute("href")), hint: !document.getElementById("savedNote").hidden, box: !document.getElementById("savedBox").hidden }));
    check("saved: a new stop isn't starred", (await star())[0] === "false", await star());
    await page.click("#star");
    check("saved: tapping the star saves the stop", (await star()).join("|") === "true|Remove from saved stops" && (await page.evaluate(() => localStorage.getItem("bus10.saved"))) === '["' + NEXT + '"]', [await star(), await page.evaluate(() => localStorage.getItem("bus10.saved"))]);
    await page.evaluate(() => { location.hash = "#stop/82071"; }); await wait(500);
    await page.click("#star");
    await page.evaluate(() => { location.hash = "#near"; }); await wait(500);
    let v = await savedRows();
    check("saved: both stops listed under Saved, in the order saved", v.rows.join(",") === "#stop/" + NEXT + ",#stop/82071" && !v.hint && v.box, v);
    await wait(1500);
    const etas = await page.evaluate(() => [...document.querySelectorAll("#savedList .etas")].map(e => [...e.querySelectorAll(".eta")].map(c => c.textContent)));
    check("saved: each saved stop shows its next buses, soonest first", etas.length === 2 && /^313 min$/.test(etas[0][0]) && etas[0].length === 4 && /^104 min$/.test(etas[1][0]), etas);
    await page.reload({ waitUntil: "load" }); await wait(1200);
    v = await savedRows();
    check("saved: still there after the app is reopened", v.rows.join(",") === "#stop/" + NEXT + ",#stop/82071", v);
    await page.type("#q", "dunman");
    check("saved: a search shows only its results", !(await savedRows()).box, await savedRows());
    await page.evaluate(() => { document.getElementById("q").value = ""; location.hash = "#stop/" + 82079; }); await wait(500);   // let the slide-in finish: taps during it are ignored, as in iPhone apps
    await page.click("#star");
    await page.evaluate(() => { location.hash = "#stop/82071"; }); await wait(500);
    await page.click("#star");
    await page.evaluate(() => { location.hash = "#near"; }); await wait(500);
    v = await savedRows();
    check("saved: tapping the star again removes it; the hint comes back", v.rows.length === 0 && v.hint && (await page.evaluate(() => localStorage.getItem("bus10.saved"))) === "[]", v);
    await page.evaluate(() => localStorage.clear());
  } });
  check("saved: no script errors", errors.length === 0, errors);
}

// 12. Offline: once opened, the app opens again with no connection at all, from the copy sw.js keeps.
{
  const srv = await serve(8766), context = await browser.createBrowserContext(), page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("http://127.0.0.1:8766/index.html", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await wait(1000);
  srv.close(); srv.closeAllConnections();   // the connection is gone: nothing answers at that address now
  await page.setOfflineMode(true);           // and no internet either, so the real bus feed can't answer
  await page.reload({ waitUntil: "load" }); await wait(1500);
  const o = await page.evaluate(() => [document.getElementById("tName").textContent, document.getElementById("heroTime").textContent, !!navigator.serviceWorker.controller, document.getElementById("heroLbl").textContent]);
  // "Offline", or the kept times greyed as "Last known" when the real feed answered before the server went away
  check("offline: the app still opens with no connection", o[0] === "Opp Tg Katong Girls' Sch" && (o[1] === "Offline" || /^Last known/.test(o[3])) && o[2], o);
  await page.evaluate(() => { location.hash = "#near"; }); await wait(800);
  await page.type("#q", "10"); await wait(600);
  const n = await page.evaluate(() => [document.querySelectorAll("#busList a").length, document.querySelectorAll("#nearList a").length]);
  check("offline: stop and bus search still work", n[0] > 0 && n[1] > 0, n);
  check("offline: no script errors", errors.length === 0, errors);
  await context.close();
}

await browser.close();
server.close();
console.log(results.join("\n"));
console.log(failures ? failures + " FAILED" : "ALL PASSED");
process.exit(failures ? 1 : 0);
