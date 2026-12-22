// The map when times get old, moving focus with the keyboard, scrolling with the bar hidden, tap sizes, layouts and the timetable's wording.
import { suite, open, start, bus, svc, secs, wait, MIN } from "./kit.mjs";
const { check, group, done } = suite("screen"), app = await start(8773);
const AT = { latitude: 1.30726, longitude: 103.89545, accuracy: 20 };
const three = () => [svc("10", bus(4 * MIN + 12000), bus(16 * MIN + 40000, { load: "SDA", lat: 1.3141, lng: 103.9338 }), bus(31 * MIN, { gps: false, type: "SD" })), svc("31", bus(6 * MIN, { dest: "52009" }))];
const go = (o = {}) => open(app.browser, app.base, { feed: three, ...o });
const map = t => t.page.evaluate(() => { const r = q => [...document.querySelectorAll("#map " + q)]; return { pins: r(".pin:not(.stop)").map(p => p.textContent + "|" + getComputedStyle(p).backgroundColor), line: (r(".leaflet-overlay-pane path")[0] || { getAttribute: () => null }).getAttribute("stroke"), note: document.getElementById("mapnote").textContent, box: !document.getElementById("mapbox").hidden, stop: (r(".pin.stop")[0] ? r(".pin.stop")[0].getBoundingClientRect().x : null), hero: document.getElementById("heroTime").textContent, words: (document.getElementById("mapSr") || {}).textContent || "" }; });
const GREY = "rgb(149, 156, 173)";

group("map: fresh, old, gone, back", async () => {
  const t = await go(); await wait(900);
  let m = await map(t);
  check("map: live buses are in their colours", m.pins.join() === "1|rgb(142, 166, 255),2|rgb(95, 211, 179)" && m.note === "", m);
  check("map: the positions are also given in words", /Bus 1/.test(m.words) && /Bus 2/.test(m.words), m.words);
  await t.page.evaluate(() => document.getElementById("mapbox").scrollIntoView({ block: "center" })); await wait(100);
  const b = await (await t.page.$("#map")).boundingBox();
  await t.page.mouse.move(b.x + 150, b.y + 150); await t.page.mouse.down(); await t.page.mouse.move(b.x + 90, b.y + 120, { steps: 6 }); await t.page.mouse.up(); await wait(500);
  const moved = (await map(t)).stop;
  t.feed = () => ({ hang: true });
  await t.jump(50000); m = await map(t);
  check("map: once times are old, pins and line go grey and it says so, with no new answer from the feed", m.pins.every(p => p.endsWith(GREY)) && m.pins.length === 2 && m.line === "#959cad" && /^Last known positions, \d+ s ago/.test(m.note) && /last known/i.test(m.words), m);
  check("map: your own pan stays put while it updates", Math.abs(m.stop - moved) < 1, [moved, m.stop]);
  t.feed = () => ({ status: 503 }); await t.jump(5 * MIN + 20000); m = await map(t);
  check("map: a bus that has gone comes off by itself, and the next one takes number 1 as in the ring", m.pins.length === 1 && m.pins[0] === "1|" + GREY && /^1[01]:/.test(m.hero), m);
  await t.jump(40 * MIN); m = await map(t);
  check("map: with every bus gone there are no bus pins or line", m.pins.length === 0 && m.line === null && !/^\d/.test(m.hero), m);
  t.feed = three; await t.refresh(700); m = await map(t);
  check("map: back to colour when the feed is back, without moving the map", m.pins.length === 2 && !m.pins[0].endsWith(GREY) && m.note === "" && Math.abs(m.stop - moved) < 1 && t.errors.length === 0, [m, moved, t.errors]);
  await t.close();
});
group("map: a failed refresh, and a removed bus", async () => {
  const t = await go(); await wait(700);
  t.feed = () => ({ status: 500 }); await t.refresh(1200);
  let m = await map(t);
  check("map: grey straight after a failed refresh", m.pins.length === 2 && m.pins.every(p => p.endsWith(GREY)) && /^Last known/.test(m.note), m);
  t.feed = () => three().slice(0, 1).map(s => ({ ...s, buses: s.buses.slice(0, 1) })); await t.refresh(700); m = await map(t);
  check("map: a bus missing from the next answer comes off", m.pins.length === 1 && m.note === "", m);
  await t.close();
});
group("map can't load", async () => {
  const t = await go({ leaflet: false });
  const m = await map(t), v = await t.ids("heroTime", "fresh");
  check("map files missing: says so, and the times still work", !m.box && /Map/.test(m.note) && /unavailable/i.test(m.note) && /^4:/.test(v.heroTime) && /^Live/.test(v.fresh), [m, v]);
  t.leaflet = true; await t.refresh(1500);
  check("map files missing: tried again when the connection is back", (await map(t)).box && !/unavailable/i.test((await map(t)).note), await map(t));
  await t.close();
  const u = await go({ tiles: false }); await wait(900);
  const w = await map(u), x = await u.ids("fresh");
  check("map pictures missing: pins stay, it says so, and the feed still counts as live", w.pins.length === 2 && /map/i.test(w.note) && /^Live/.test(x.fresh), [w, x]);
  await u.close();
});

group("top edge", async () => {
  // iOS fills the strip behind the clock with one flat colour; the page must start in it, or a line shows between the two.
  const t = await go({ geo: AT }), top = async () => { const png = await t.page.screenshot({ encoding: "base64", clip: { x: 0, y: 0, width: 390, height: 6 } }); return t.page.evaluate(async b => { const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, i.width, i.height).data, s = new Set(); for (let k = 0; k < d.length; k += 4) s.add([d[k], d[k + 1], d[k + 2]].join()); return [...s]; }, png); };
  for (const h of ["#", "#near", "#stop/82079", "#bus/10"]) {
    await t.hash(h, 900); await t.page.evaluate(() => { document.getElementById("scroller").scrollTop = 0; }); await wait(400);
    const a = await top(); await t.page.evaluate(() => { document.getElementById("scroller").scrollTop = 150; }); await wait(500);
    const b = await top();
    check("top edge of " + h + ": one plain colour, the page's own, also when scrolled", a.join("|") === "10,12,16" && b.join("|") === "10,12,16", [a, b]);
  }
  await t.close();
});
group("no outline after a tap", async () => {
  // iPhone Safari counts the heading as :focus-visible after a tap and Chrome doesn't, so that state is switched on by hand here.
  const t = await go({ geo: AT }), c = await t.page.createCDPSession(), H = "#viewNear h1";
  await c.send("DOM.enable"); await c.send("CSS.enable");
  const line = async q => { const { root } = await c.send("DOM.getDocument"), { nodeId } = await c.send("DOM.querySelector", { nodeId: root.nodeId, selector: q }); await c.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["focus", "focus-visible"] }); return t.page.evaluate(q => getComputedStyle(document.querySelector(q)).outlineStyle, q); };
  await t.page.tap("#tabNear"); await wait(900);
  check("tap: Nearby's heading has the focus (for VoiceOver) but no outline", (await t.focus()).tag === "H1" && await line(H) === "none", [await t.focus(), await line(H)]);
  await t.page.tap("#q"); await t.page.keyboard.type("10"); await wait(300);
  check("tap: typing a search doesn't bring the outline on", await line(H) === "none", await line(H));
  await t.page.keyboard.press("Tab");
  check("tap: a Tab press does", await line(H) === "solid", await line(H));
  await t.page.tap("#q");
  check("tap: and the next tap takes it away again", await line(H) === "none", await line(H));
  await t.close();
});

for (const reduce of [false, true]) group("keyboard journey" + (reduce ? " with Reduce Motion" : ""), async () => {
  const tag = "keyboard" + (reduce ? " (Reduce Motion)" : "") + ": ", key = async (k, ms = 750) => { await t.page.keyboard.press(k); await wait(ms); };
  const t = await go({ geo: AT, reduce }), hash = () => t.page.evaluate(() => location.hash);
  const tabTo = async test => { for (let i = 0; i < 90; i++) { await t.page.keyboard.press("Tab"); const f = await t.focus(); if (test(f)) return f; } return null; };
  check(tag + "opening the app doesn't move focus", (await t.focus()).tag === "BODY", await t.focus());
  await tabTo(f => f.id === "tabNear"); await key("Enter", 900);
  let f = await t.focus();
  check(tag + "Nearby opens with focus on its heading, visibly", f.tag === "H1" && f.view === "viewNear" && f.outline !== "none", f);
  await key("Tab", 50); await key("Tab", 50); f = await t.focus();
  check(tag + "the next controls are the new screen's own", f.id === "q" || f.id === "locate", f);
  if (f.id !== "q") await tabTo(f => f.id === "q");
  await t.page.keyboard.type("10"); await wait(700);
  await tabTo(f => f.href === "#bus/10"); await key("Enter", 900); f = await t.focus();
  check(tag + "a bus opens its route, focus on the heading", await hash() === "#bus/10" && f.tag === "H1" && f.view === "viewRoute", f);
  f = await tabTo(f => f.href === "#stop/82071/10"); const sc = await t.page.evaluate(() => document.getElementById("scroller").scrollTop);
  const tabs = await t.page.evaluate(() => document.querySelector(".tabs").getBoundingClientRect().top);
  check(tag + "the focused stop isn't behind the header or the tabs", !!f && f.top >= 60 && f.bottom <= tabs && f.outline !== "none", [f, tabs]);
  await key("Enter", 900); f = await t.focus();
  check(tag + "the ring opens with focus on its heading", await hash() === "#stop/82071/10" && f.tag === "H1" && f.view === "viewHome", f);
  await tabTo(f => f.id === "back"); await key("Enter", 900); f = await t.focus();
  const sc2 = await t.page.evaluate(() => document.getElementById("scroller").scrollTop);
  check(tag + "Back returns to the row you came from, at the same scroll position", await hash() === "#bus/10" && f.href === "#stop/82071/10" && Math.abs(sc - sc2) < 3 && f.top >= 60 && f.bottom <= tabs, [f, sc, sc2]);
  await t.hash("#near"); await t.hash("#stop/82079"); await tabTo(f => (f.href || "").startsWith("#stop/82079/31")); await key("Enter", 900); f = await t.focus();
  check(tag + "stop to ring moves focus to the ring's heading", f.tag === "H1" && f.view === "viewHome", f);
  await t.page.goBack(); await wait(900); f = await t.focus();
  check(tag + "the browser's Back does the same", (f.href || "").startsWith("#stop/82079/31"), f);
  await t.page.evaluate(() => { location.hash = "#near"; location.hash = "#stop/82071"; location.hash = "#bus/31"; }); await wait(1200); f = await t.focus();
  check(tag + "going through screens quickly ends with focus on the last one", f.tag === "H1" && f.view === "viewRoute" && t.errors.length === 0, [f, t.errors]);
  await t.close();
});
group("focus while Nearby updates", async () => {
  const t = await go({ hash: "#near", geo: AT, storage: { "bus10.saved": '["82079"]' } });
  await t.page.evaluate(() => document.querySelector('#nearList a[href="#stop/82079"]').focus());
  await t.page.evaluate(() => document.getElementById("locate").click()); await wait(700);
  const f = await t.focus();
  check("a new location doesn't throw focus off the row you're on", f.href === "#stop/82079", f);
  await t.close();
});

const pos = t => t.page.evaluate(() => { const s = document.getElementById("scroller"); return { y: s.scrollTop, max: s.scrollHeight - s.clientHeight, x: s.scrollLeft, page: document.scrollingElement.scrollTop, off: s.getBoundingClientRect().right - innerWidth, width: getComputedStyle(s).scrollbarWidth }; });
group("scrolling with the bar hidden", async () => {
  for (const [name, o] of [["phone", {}], ["computer", { mobile: false, width: 1200, height: 700 }], ["sideways", { width: 844, height: 390 }], ["narrow", { width: 320, height: 568 }]]) {
    const t = await go({ hash: "#stop/82079", feed: () => Array.from({ length: 16 }, (_, i) => svc(String(10 + i), bus((i + 2) * MIN))), ...o });
    const y0 = await pos(t);
    check(`scroll (${name}): the bar is hidden and off screen, and there is something to scroll`, y0.off >= 20 && y0.width === "none" && y0.max > 100, y0);
    await t.page.keyboard.press("PageDown"); await wait(500); const k = await pos(t);
    check(`scroll (${name}): Page Down works as soon as the app opens`, k.y > 50, k);
    await t.page.keyboard.press("Home"); await wait(500);
    check(`scroll (${name}): Home goes back to the top`, (await pos(t)).y === 0, await pos(t));
    if (o.mobile === false) { await t.page.mouse.move(600, 400); await t.page.mouse.wheel({ deltaY: 300 }); await wait(400); check(`scroll (${name}): mouse wheel and trackpad`, (await pos(t)).y > 100, await pos(t)); await t.page.mouse.move(1190, 400); await t.page.mouse.wheel({ deltaY: -300 }); await wait(400); check(`scroll (${name}): also with the pointer at the edge of the window`, (await pos(t)).y < 50, await pos(t)); }
    else {
      const c = await t.page.createCDPSession(), mid = (o.width || 390) / 2, y = Math.round((o.height || 844) * .7);
      const drag = async (dx, dy) => { const at = (type, k) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: mid + dx * k, y: y + dy * k }] }); await at("touchStart", 0); for (let k = .1; k < 1.01; k += .1) { await at("touchMove", k); await wait(16); } await at("touchEnd"); await wait(400); };
      await drag(0, -170);
      check(`scroll (${name}): touch`, (await pos(t)).y > 100, await pos(t));
      await drag(-120, 0);
    }
    await t.page.keyboard.press("End"); await wait(600);
    const end = await t.page.evaluate(() => { const a = [...document.querySelectorAll("#viewStop main a")].pop() || document.body; return [a.getBoundingClientRect().bottom, document.querySelector(".tabs").getBoundingClientRect().top, document.querySelector("#viewStop .top").getBoundingClientRect().top]; });
    check(`scroll (${name}): the last row clears the tabs, the header stays, nothing moves sideways`, end[0] <= end[1] && Math.abs(end[2]) < 1 && (await pos(t)).x === 0 && (await pos(t)).page === 0, [end, await pos(t)]);
    await t.close();
  }
});

group("tap sizes and labels", async () => {
  const t = await go(); await wait(700);
  // Probes 22 px either way from the middle: the control must still be what a tap there hits.
  const hit = q => t.page.evaluate(q => { const e = document.querySelector(q); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return [[0, -21.5], [0, 21.5], [-21.5, 0], [21.5, 0]].every(([a, b]) => { const h = document.elementFromPoint(x + a, y + b); return h && (h === e || e.contains(h)); }); }, q);
  for (const q of ["#status", "#recenter", "#refresh"]) check("tap size: " + q + " answers across 44 by 44", await hit(q), false);
  const m = await t.page.evaluate(() => { const e = document.getElementById("map"), d = e.getAttribute("aria-describedby"); return { tab: e.tabIndex, role: e.getAttribute("role"), label: e.getAttribute("aria-label"), words: d && document.getElementById(d) ? document.getElementById(d).textContent : "" }; });
  check("map: can be reached and moved with the keyboard, and isn't announced as a picture", m.tab === 0 && m.role !== "img" && m.label && m.words.length > 10, m);
  await t.page.focus("#map"); const a = (await map(t)).stop; await t.page.keyboard.press("ArrowRight"); await wait(600);
  check("map: arrow keys move it", Math.abs((await map(t)).stop - a) > 20, a);
  await t.page.focus("#recenter"); await t.page.keyboard.press("Enter"); await wait(700);
  check("map: Recenter works from the keyboard", Math.abs((await map(t)).stop - a) < 5, [(await map(t)).stop, a]);
  check("map: the OneMap credit is there", /OneMap/.test(await t.text(".leaflet-control-attribution")) && /Singapore Land Authority/.test(await t.text(".leaflet-control-attribution")), null);
  await t.hash("#stop/82079");
  const r = (await t.rows()).find(r => r.no === "10");
  check("stop rows: the spoken label has the time, how full it is, and live or scheduled", /4 min/.test(r.label) && /seats free/i.test(r.label) && /live|gps/i.test(r.label), r);
  t.feed = () => ({ status: 500 }); await t.refresh(1200);
  check("stop rows: and says Last known when it is", /last known/i.test((await t.rows()).find(r => r.no === "10").label), (await t.rows())[0]);
  await t.close();
});

// 22 Dec 2026 is a Tuesday; firstlast.json has bus 10 at 82071 at 5:41 AM - 11:40 PM on weekdays.
for (const [when, name, test] of [
  ["2026-12-22T12:00:00+08:00", "midday", v => /5:41\sAM/.test(v.hoursT) && /weekday/i.test(v.hoursQ) && /public holiday/i.test(v.hoursQ)],
  ["2026-12-22T03:30:00+08:00", "3:30 AM", v => v.heroTime === "Not running" && /First bus at 5:41\sAM/.test(v.heroSub) && /public holiday/i.test(v.hoursQ)],
  ["2026-12-27T12:00:00+08:00", "Sunday", v => /sunday/i.test(v.hoursQ) && !/public holiday/i.test(v.hoursQ)],
]) group("timetable at " + name, async () => {
  const t = await go({ at: when, feed: () => [svc("31", bus(6 * MIN))] });
  const v = await t.ids("heroTime", "heroSub", "hoursT", "hoursQ");
  check("timetable (" + name + "): right day's times, and says when public holidays may differ", test({ ...v, hoursQ: v.hoursQ || "" }), v);
  if (name === "3:30 AM") { t.feed = three; await t.refresh(); check("timetable: a live bus always wins over Not running", /^4:/.test((await t.ids("heroTime")).heroTime), await t.ids("heroTime")); }
  await t.close();
});

const failed = await done(4);
await app.stop();
process.exit(failed ? 1 : 0);
