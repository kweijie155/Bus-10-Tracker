// The animations: each plays when something happened and never again by itself, the text is right from the first frame, taps still count,
// nothing is left behind, and Reduce Motion turns all of it off.
import { suite, open, start, bus, svc, wait, MIN } from "./kit.mjs";
const a = await start(8774), { check, group, done } = suite("motion");
const AT = { latitude: 1.30726, longitude: 103.89545, accuracy: 20 }, far = { lat: 1.3141, lng: 103.9338 };
const three = (m = 4 * MIN + 12000, o = {}) => [svc("10", bus(m, o), bus(m + 10 * MIN, { ...far, load: "SDA" }), bus(m + 22 * MIN, { gps: false }))];
const later = () => [svc("10", bus(10 * MIN + 30000, { ...far, load: "SDA" }), bus(22 * MIN + 30000, { gps: false }), bus(34 * MIN))];
const stop = () => [svc("10", bus(4 * MIN)), svc("31", bus(6 * MIN, { dest: "52009" })), svc("43", bus(9 * MIN, { dest: "65009" }))];
// Notes every animation the app starts from its scripts: what moved, and how.
const spy = () => { window.__plays = []; const real = Element.prototype.animate; Element.prototype.animate = function (f, o) { window.__plays.push({ on: this.id || this.className.baseVal || this.className || this.tagName, inside: (this.closest("[id]") || {}).id, frames: JSON.stringify(f), ms: o.duration + (o.delay || 0), at: performance.now() }); return real.call(this, f, o); }; };
const plays = (t, clear = true) => t.page.evaluate(c => { const p = window.__plays; if (c) window.__plays = []; return p; }, clear);
// Waits for something to become true instead of guessing how long a busy test machine takes.
const until = async (look, ok, ms = 5000) => { const end = Date.now() + ms; let x = await look(); while (!ok(x) && Date.now() < end) { await wait(40); x = await look(); } return x; };
const P = t => t.page.evaluate(() => +document.getElementById("ring").style.getPropertyValue("--p"));

group("digits", async () => {
  const t = await open(a.browser, a.base, { init: spy, feed: () => three() });
  await wait(1200); await plays(t);
  const seen = await t.page.evaluate(async () => { const e = document.getElementById("heroTime"), out = []; for (let i = 0; i < 120; i++) { await new Promise(requestAnimationFrame); if (out[out.length - 1] !== e.textContent) out.push(e.textContent); } return out; });
  check("digits: the countdown is always one whole time, also while a digit rolls", seen.length >= 2 && seen.every(x => /^\d:\d\d$/.test(x)), seen);
  const p = await plays(t), rolled = p.filter(x => x.inside === "heroTime");
  check("digits: only the ones that changed roll, and in under 0.3 s", rolled.length >= 2 && rolled.length <= 12 && rolled.every(x => x.ms <= 300), rolled.map(x => x.ms));
  check("digits: between two answers from the feed nothing else on the page moves", p.length === rolled.length, p.filter(x => x.inside !== "heroTime").map(x => x.on));
  const w = await t.page.evaluate(() => [document.getElementById("t2").children.length, document.getElementById("heroSr").textContent]);
  check("digits: VoiceOver still gets whole numbers", w[0] === 0 && /^Bus 10 in \d+ minutes \d+ seconds/.test(w[1]), w);
  check("digits: no errors", t.errors.length === 0, t.errors);
  await t.close();
});

group("ring", async () => {
  const t = await open(a.browser, a.base, { init: spy, feed: () => three(6 * MIN) });
  await wait(1200);
  const p = await P(t); check("ring: 6 minutes away is four fifths closed", Math.abs(p - .8) < .01, p);
  const arc = await t.page.evaluate(() => { const r = document.getElementById("ring"); return [getComputedStyle(r).getPropertyValue("--p"), getComputedStyle(r.querySelector(".dotg")).transform, getComputedStyle(r.querySelector(".arc")).backgroundImage.slice(0, 20)]; });
  check("ring: the arc and the dot follow the same number", Math.abs(arc[0] - .8) < .01 && /^matrix\(0\.3/.test(arc[1]) && /conic/.test(arc[2]), arc);
  t.feed = () => three(50000); await t.refresh(900);
  const n = await t.page.evaluate(() => [document.getElementById("heroTime").textContent, document.getElementById("ring").className, document.getElementById("ring").dataset.p]);
  check("ring: closes all the way at Now", n[0] === "Now" && /\bnow\b/.test(n[1]) && n[2] === "1", n);
  const waves = async () => t.page.evaluate(() => document.getAnimations().filter(x => x.animationName === "wave").length);
  check("ring: sends out waves at Now, while the times are live", await waves() === 1, await waves());
  t.feed = () => ({ status: 500 }); await t.refresh(1200);
  check("ring: no waves once the times are old", await waves() === 0, await waves());
  await t.close();
});

group("hand-off", async () => {
  const t = await open(a.browser, a.base, { init: spy, feed: () => three(30000) });
  await wait(1300); await plays(t);
  t.feed = later; await t.refresh(250);
  const p = await plays(t), lanes = p.filter(x => /^lane/.test(x.on));
  check("hand-off: when bus 1 leaves, the others keep their place on the line and take over its number", lanes.length === 4 && lanes.some(x => /"opacity":0/.test(x.frames) && /^\[\{\},/.test(x.frames)), lanes);
  check("hand-off: the cards' times slide in from the right", ["t2", "t3"].every(id => p.some(x => x.on.includes("v num") && x.inside === id || x.on === id)), p.map(x => x.on));
  await wait(1300);
  const m = await t.page.evaluate(() => ({ lanes: document.querySelectorAll(".lane").length, marks: [...document.querySelectorAll(".mark:not([hidden])")].map(x => x.textContent).join("") }));
  check("hand-off: nothing is left behind", m.lanes === 3 && m.marks === "123", m);
  await plays(t); await t.refresh(400);
  const again = (await plays(t)).filter(x => /^lane|^t[23]$/.test(x.on) || x.inside === "rail");
  check("hand-off: the same answer again moves nothing", again.length === 0, again);
  await t.close();
});

group("jump", async () => {
  const t = await open(a.browser, a.base, { init: spy, feed: () => three(5 * MIN) });
  await wait(1200); await plays(t);
  t.feed = () => three(7 * MIN); await t.refresh(400);
  const p = await plays(t);
  check("estimate moves by 2 minutes: digits roll up, but it isn't taken for the next bus", p.some(x => x.inside === "heroTime" && /translateY\(45%\)/.test(x.frames)) && !p.some(x => /^lane/.test(x.on)), p.map(x => [x.on, x.frames]));
  await t.close();
});

group("rows", async () => {
  const t = await open(a.browser, a.base, { init: spy, hash: "#stop/82079", feed: stop });
  await wait(600);
  let p = (await plays(t)).filter(x => x.on === "LI" && x.inside === "svcList");
  check("stop page: the first rows come in as a wave of under 0.6 s", p.length === 3 && p.every(x => x.ms <= 600) && new Set(p.map(x => x.ms)).size === 3, p);
  await t.refresh(500);
  p = (await plays(t)).filter(x => x.inside === "svcList");
  check("stop page: a refresh moves no rows", p.filter(x => x.on === "LI").length === 0, p);
  t.feed = () => stop().filter(s => s.no !== "31"); await t.refresh(120);
  p = (await plays(t)).filter(x => x.on === "LI");
  check("stop page: when a bus goes, the row below slides up to its place", p.length === 1 && /translateY\(\d+(\.\d+)?px\)/.test(p[0].frames), p);
  t.feed = stop; await t.refresh(60);
  await t.page.evaluate(() => { document.querySelector('#svcList a[href*="/43"]').click(); }); await wait(900);
  check("stop page: a tap while rows are still moving counts", (await t.page.evaluate(() => location.hash)).startsWith("#stop/82079/43"));
  await t.close();
});

group("number travels", async () => {
  const t = await open(a.browser, a.base, { hash: "#stop/82079", feed: stop });
  const names = () => t.page.evaluate(() => [...document.querySelectorAll("*")].filter(e => e.style.viewTransitionName).map(e => e.className + ":" + e.textContent));
  const during = async (act, view) => { await t.page.evaluate(act); await until(() => t.page.evaluate(v => !document.getElementById(v).hidden, view), Boolean); return names(); };
  const left = () => t.page.evaluate(() => [...document.querySelectorAll("*")].filter(e => e.style.viewTransitionName).length + Object.keys(document.documentElement.dataset).filter(k => k === "nav").length);
  let n = await during(() => { document.querySelector('#svcList a[href*="/43"]').click(); }, "viewHome");
  check("bus number: goes from the tapped row to the header, then lets go", n.join() === "plate num:43" && await until(left, x => !x) === 0, n);
  n = await during(() => { history.back(); }, "viewStop");
  check("bus number: and back into its row", n.join() === "badge num:43" && await until(left, x => !x) === 0, n);
  n = await during(() => { location.hash = "#bus/10"; }, "viewRoute");
  check("bus number: stays home when the next screen is about another bus or has no row for it", n.length === 0 && await until(left, x => !x) === 0, n);
  await t.page.evaluate(() => { history.back(); }); await wait(60); await t.page.evaluate(() => { location.hash = "#near"; }); await wait(60); await t.page.evaluate(() => { location.hash = "#stop/82079/31"; }); await wait(500);
  check("bus number: three quick screen changes leave nothing behind", await until(left, x => !x) === 0 && !(await t.page.evaluate(() => document.getElementById("viewHome").hidden)) && t.errors.length === 0, [await left(), t.errors]);
  await t.close();
});

group("map", async () => {
  const t = await open(a.browser, a.base, { init: spy, feed: () => three() });
  await wait(1500);
  await t.page.evaluate(() => { window.__pin = document.querySelector("#map .pin.b1").parentElement; });
  let p = await plays(t);
  check("map: the road to the stop draws itself once", p.filter(x => /strokeDashoffset/.test(x.frames)).length === 1, p.map(x => x.on));
  t.feed = () => three(4 * MIN, { lat: 1.3080, lng: 103.9080 }); await t.refresh(250);
  const g = await t.page.evaluate(() => { const e = document.querySelector("#map .pin.b1").parentElement; return [e === window.__pin, e.classList.contains("glide"), getComputedStyle(e).transitionProperty, !!document.querySelector("#map .pin.b1.ping")]; });
  check("map: a bus that moved glides there with the same pin, and sends out a ring", g[0] && g[1] && g[2] === "transform" && g[3], g);
  await wait(1500);
  const h = await t.page.evaluate(() => [document.querySelectorAll(".glide").length, document.querySelectorAll("#map .pin").length]);
  check("map: the glide is over after a second, so zooming isn't slowed", h[0] === 0 && h[1] === 3, h);
  p = await plays(t); check("map: the road isn't drawn again on a refresh", !p.some(x => /strokeDashoffset/.test(x.frames)), p.map(x => x.on));
  const tip = await t.page.evaluate(() => { const b = document.querySelector("#map .pin.stop").getBoundingClientRect(), m = document.querySelector("#map .pin.stop").parentElement.getBoundingClientRect(); return [b.height, m.bottom - b.bottom]; });
  check("map: the stop's label is 28 px tall and points at the stop", tip[0] === 28 && tip[1] >= 0 && tip[1] <= 8, tip);
  await t.close();
});

group("header countdown", async () => {
  const t = await open(a.browser, a.base, { feed: () => three() });
  const look = () => t.page.evaluate(() => { const o = id => +getComputedStyle(document.getElementById(id)).opacity; return { sub: o("tSub"), mini: o("tMini"), text: document.getElementById("tMini").textContent, hidden: document.getElementById("tMini").getAttribute("aria-hidden"), tall: document.querySelector("#viewHome .top").getBoundingClientRect().height }; });
  const scroll = async y => { await t.page.evaluate(y => { document.getElementById("scroller").scrollTop = y; }, y); await wait(600); };
  const s0 = await look(); await scroll(420); const s1 = await look();
  check("header: shows the countdown once the ring is scrolled away, without changing size", s0.mini === 0 && s0.sub === 1 && s1.mini === 1 && s1.sub === 0 && /^Next bus in \d:\d\d$/.test(s1.text) && s0.tall === s1.tall && s1.hidden === "true", [s0, s1]);
  t.feed = () => ({ status: 500 }); await t.refresh(700);
  const s2 = await look(), grey = await t.page.evaluate(() => getComputedStyle(document.getElementById("tMini")).color);
  check("header: greyed as Last known when the feed drops", /^Last known: next bus in/.test(s2.text) && grey === "rgb(149, 156, 173)", [s2, grey]);
  await scroll(0); const s3 = await look();
  check("header: back to the stop's details at the top", s3.mini === 0 && s3.sub === 1, s3);
  await t.close();
});

group("waiting", async () => {
  const t = await open(a.browser, a.base, { feed: () => ({ hang: true }) });
  const look = () => t.page.evaluate(() => [document.getElementById("ring").className, document.getElementById("viewHome").className, document.getElementById("svcWait").hidden, document.getElementById("nearWait").hidden]);
  let w = await look(); check("waiting: a light runs round the ring until the first answer", /seek/.test(w[0]) && /loading/.test(w[1]), w);
  await t.hash("#stop/82079"); w = await look(); check("waiting: the stop page shows placeholder rows", w[2] === false, w);
  t.feed = stop; await wait(8600); w = await look();
  check("waiting: they go when the times are in", w[2] === true && (await t.rows()).length === 3, [w, (await t.rows()).length]);
  await t.close();
});

group("waiting that fails", async () => {
  const t = await open(a.browser, a.base, { hash: "#near", geo: AT, init: () => { const real = window.fetch; window.fetch = (u, o) => /stops\.json/.test(String(u)) ? Promise.reject(new Error("offline")) : real(u, o); } });
  const w = await until(() => t.page.evaluate(() => [document.getElementById("nearNote").textContent, document.getElementById("nearWait").hidden]), x => /Couldn't load/.test(x[0]));
  check("waiting: no placeholder rows under an error message", /Couldn't load/.test(w[0]) && w[1] === true, w);
  await t.close();
});

group("switch and tabs", async () => {
  const t = await open(a.browser, a.base, { hash: "#bus/10", geo: AT, feed: () => three() });
  await wait(900);
  const thumb = () => t.page.evaluate(() => { const s = document.getElementById("rDirs"); return [s.style.getPropertyValue("--i"), s.style.getPropertyValue("--n"), [...s.children].findIndex(b => b.getAttribute("aria-pressed") === "true")]; });
  const was = await thumb(); await t.page.evaluate(i => { document.getElementById("rDirs").children[1 - i].click(); }, was[2]); await wait(500);
  const now = await thumb();
  check("direction switch: the highlight sits under the button that is on", was[0] === String(was[2]) && now[0] === String(now[2]) && now[2] === 1 - was[2] && now[1] === "2", [was, now]);
  const lamp = () => t.page.evaluate(() => { const l = document.querySelector(".lamp").getBoundingClientRect(), s = document.querySelector(".tab[aria-current] svg").getBoundingClientRect(); return Math.abs(l.left + l.width / 2 - s.left - s.width / 2); });
  const l1 = await until(lamp, d => d < 1.5); await t.page.evaluate(() => { document.getElementById("tabHome").click(); });
  await until(() => t.page.evaluate(() => document.getElementById("tabHome").hasAttribute("aria-current")), Boolean); const l2 = await until(lamp, d => d < 1.5);
  check("tabs: the light sits over the open tab", l1 < 1.5 && l2 < 1.5, [l1, l2]);
  await t.close();
});

group("tab light", async () => {
  await Promise.all([[320, 640], [844, 390]].map(async ([width, height]) => {
    const t = await open(a.browser, a.base, { width, height, feed: () => three() });
    const d = await t.page.evaluate(() => { const l = document.querySelector(".lamp").getBoundingClientRect(), s = document.querySelector("#tabHome svg").getBoundingClientRect(); return Math.abs(l.left + l.width / 2 - s.left - s.width / 2); });
    check(`tabs: also at ${width} x ${height}`, d < 1.5, d); await t.close();
  }));
});

group("message", async () => {
  const t = await open(a.browser, a.base, { hash: "#stop/82079", feed: stop, init: () => { Storage.prototype.setItem = () => { throw new Error("full"); }; } });
  await t.page.evaluate(() => document.getElementById("star").click()); await wait(700);
  const on = await t.page.evaluate(() => { const e = document.getElementById("toast"); return [e.textContent, getComputedStyle(e).opacity]; });
  await wait(6000);
  const off = await t.page.evaluate(() => { const e = document.getElementById("toast"); return [e.textContent, e.className]; });
  check("message: slides in, then goes and leaves nothing", /Couldn't save/.test(on[0]) && on[1] === "1" && off[0] === "" && off[1] === "toast", [on, off]);
  await t.close();
});

group("reduce motion", async () => {
  const t = await open(a.browser, a.base, { init: spy, reduce: true, geo: AT, feed: () => three(30000) });
  await wait(600); t.feed = later; await t.refresh(400);
  const time = await t.page.evaluate(() => document.getElementById("heroTime").textContent);
  await t.hash("#stop/82079"); t.feed = stop; await t.refresh(400); await t.hash("#bus/10"); await t.page.evaluate(() => { document.getElementById("rDirs").children[1].click(); }); await t.hash("#near");
  const p = await plays(t), css = await t.page.evaluate(() => document.getAnimations().length);
  check("reduce motion: nothing is animated, on any screen", p.length === 0 && css === 0, [p.map(x => x.on), css]);
  check("reduce motion: everything still updates", /^10:\d\d$/.test(time) && (await t.page.evaluate(() => document.querySelectorAll("#nearList a").length)) === 15 && t.errors.length === 0, [time, t.errors]);
  await t.close();
});

group("budget", async () => {
  // At rest between two answers, with a bus on its way: only the rolling digit may be running, so the phone can idle.
  const t = await open(a.browser, a.base, { feed: () => three(12 * MIN) });
  await wait(3200);
  const busy = await t.page.evaluate(async () => { const s = new Set(); for (let i = 0; i < 90; i++) { await new Promise(requestAnimationFrame); document.getAnimations().forEach(x => { const e = x.effect.target; if (x.playState === "running" && !e.closest("#heroTime")) s.add((x.animationName || x.transitionProperty || "script") + " on " + (e.id || e.className.baseVal || e.className)); }); } return [...s]; });
  const allowed = /^(--p on (ring|sw\d)|transform on (lane|wayLeft))/;   // the ring and the line take a small step every few seconds
  check("at rest: nothing runs without a reason", busy.every(x => allowed.test(x)), busy);
  await t.close();
});

const failed = await done(5);
await a.stop();
process.exit(failed ? 1 : 0);
