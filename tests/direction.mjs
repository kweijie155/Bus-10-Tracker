// Which way is this bus going? One service can call at a stop in both directions, or twice on a loop. Each is its own row,
// link, ring, timetable line and map. Stop 66271: bus 136 both ways; bus 315 calls twice on its loop.
import { suite, open, start, bus, svc, secs, wait, MIN } from "./kit.mjs";
const { check, group, done } = suite("direction"), app = await start(8771);
const TUE = "2026-12-22T10:00:00+08:00";
const PGL = { dest: "65009", origin: "54009", lat: 1.355784, lng: 103.856347 }, AMK = { dest: "54009", origin: "65009", lat: 1.36, lng: 103.8765 };
const amk = () => svc("136", bus(8 * MIN + 20000, AMK), bus(21 * MIN, AMK)), pgl = () => svc("136", bus(3 * MIN + 20000, PGL), bus(12 * MIN, PGL));
const other = () => svc("73", bus(5 * MIN, { dest: "54009", origin: "54009", visit: 1 }));
const go = (o = {}) => open(app.browser, app.base, { hash: "#stop/66271", at: TUE, feed: () => [amk(), pgl(), other()], ...o });
const mins = s => parseInt(s, 10);

for (const flip of [false, true]) group("two directions" + (flip ? ", feed in the other order" : ""), async () => {
  const tag = flip ? "two directions (feed reversed): " : "two directions: ";
  const t = await go({ feed: () => flip ? [pgl(), other(), amk()] : [amk(), pgl(), other()] });
  const rows = (await t.rows()).filter(r => r.no === "136"), P = rows.find(r => /Punggol/.test(r.dest)), A = rows.find(r => /Ang Mo Kio/.test(r.dest));
  check(tag + "each direction has its own row and time", rows.length === 2 && P && A && mins(P.next) === 3 && mins(A.next) === 8, rows);
  for (const [name, href, want] of [["Punggol", P && P.href, 200], ["Ang Mo Kio", A && A.href, 500]]) {
    if (!href) { check(tag + "the " + name + " row opens the " + name + " bus", false, rows); continue; }
    await t.page.evaluate(h => document.querySelector('#svcList a[href="' + h + '"]').click(), href); await wait(800);
    const v = await t.ids("tSub", "heroTime");
    check(tag + "the " + name + " row opens the " + name + " bus", v.tSub.includes(name) && Math.abs(secs(v.heroTime) - want) <= 6, v);
    await t.page.click("#back"); await wait(700);
  }
  check(tag + "back returns to the stop", (await t.page.evaluate(() => location.hash)) === "#stop/66271" && t.errors.length === 0, t.errors);
  await t.close();
});

group("refresh while a row is focused", async () => {
  const t = await go();
  const at = await t.page.evaluate(() => { const a = [...document.querySelectorAll("#svcList a")].find(a => /Punggol/.test(a.textContent)); a.focus(); window.__row = a; return a.getAttribute("href"); });
  t.feed = () => [svc("70", bus(MIN * 4, { dest: "54009" })), pgl(), other(), amk()];
  await t.page.click("#sStatus"); await t.page.evaluate(() => window.__row.focus()); await wait(400);
  let f = await t.focus();
  check("refresh: the focused row stays put, and focused, when the feed order changes and a bus is added", f.href === at && await t.page.evaluate(() => window.__row === document.activeElement), f);
  t.feed = () => [amk(), pgl()]; await t.refresh();
  f = await t.focus();
  check("refresh: and when a row above it goes away", f.href === at && await t.page.evaluate(() => window.__row === document.activeElement), f);
  t.feed = () => [amk()]; await t.refresh();
  f = await t.focus();
  check("refresh: when the focused row itself goes away, focus stays on this screen", f.view === "viewStop", f);
  await t.close();
});

group("one direction only is live", async () => {
  const t = await go({ feed: () => [amk()] });
  const rows = await t.rows(), oth = await t.page.evaluate(() => [...document.querySelectorAll("#otherList a")].map(a => [a.textContent, a.getAttribute("href")]));
  const p = oth.find(o => /^136/.test(o[0]) && /Punggol/.test(o[0]));
  check("one direction live: the other is listed as having no live times", rows.length === 1 && !!p, [rows, oth]);
  await t.hash("#stop/66271/136/65009");
  const v = await t.ids("tSub", "heroTime");
  check("one direction live: its ring never borrows the other direction's times", /Punggol/.test(v.tSub) && v.heroTime === "None", v);
  await t.close();
});

for (const flip of [false, true]) group("old link without a direction" + flip, async () => {
  const t = await go({ hash: "#stop/66271/136", feed: () => flip ? [pgl(), amk()] : [amk(), pgl()] });
  const read = () => t.page.evaluate(() => ({ sub: document.getElementById("tSub").textContent, time: document.getElementById("heroTime").textContent, opts: [...document.querySelectorAll("#dirs button:not([hidden])")].map(b => [b.textContent, b.getAttribute("aria-pressed")]) }));
  const a = await read(), tag = "old link" + (flip ? " (feed reversed)" : "") + ": ";
  check(tag + "picks one direction, the same every time, says which, and offers the other", /Ang Mo Kio/.test(a.sub) && Math.abs(secs(a.time) - 500) <= 6 && a.opts.length === 2 && a.opts.filter(o => o[1] === "true").length === 1 && /Ang Mo Kio/.test(a.opts.find(o => o[1] === "true")[0]), a);
  t.feed = () => [pgl()]; await t.refresh();
  const gone = await read();
  check(tag + "doesn't jump to the other direction when its own times run out", /Ang Mo Kio/.test(gone.sub) && !/^\d/.test(gone.time), gone);
  t.feed = () => [amk(), pgl()]; await t.refresh();
  if (a.opts.length === 2) {
    await t.page.focus("#dirs button[aria-pressed=false]"); await t.page.keyboard.press("Enter"); await wait(800);
    const b = await read(), f = await t.focus();
    check(tag + "the switch shows the other direction and keeps focus on it", /Punggol/.test(b.sub) && Math.abs(secs(b.time) - 200) <= 8 && f.tag === "BUTTON" && /Punggol/.test(f.text), [b, f]);
    await t.page.click("#back"); await wait(700);
    check(tag + "back goes to the stop, not through each direction", (await t.page.evaluate(() => location.hash)) === "#stop/66271", await t.page.evaluate(() => location.hash));
  }
  await t.close();
});

group("link with a direction", async () => {
  const t = await go({ hash: "#stop/66271/136/65009" });
  const v = await t.ids("tSub", "heroTime", "hoursT");
  check("link with a direction: opens that one", /Punggol/.test(v.tSub) && Math.abs(secs(v.heroTime) - 200) <= 6, v);
  // firstlast.json has 136 twice here: 6:04 AM - 11:49 PM is towards Punggol, 6:33 AM - 12:27 AM towards Ang Mo Kio
  check("timetable: follows the direction (Punggol)", /6:04\sAM.*11:49\sPM/.test(v.hoursT), v.hoursT);
  await t.hash("#stop/66271/136/54009");
  const w = await t.ids("hoursT", "heroSub");
  check("timetable: follows the direction (Ang Mo Kio)", /6:33\sAM.*12:27\sAM/.test(w.hoursT), w.hoursT);
  check("stops away: counted along the same direction", /stops? away/.test(w.heroSub), w.heroSub);
  await t.close();
});

group("loop that calls twice", async () => {
  const L = { dest: "66009", origin: "66009" };
  const t = await go({ feed: () => [svc("315", bus(2 * MIN + 10000, { ...L, visit: 1, lat: 1.358654, lng: 103.868305 }), bus(6 * MIN + 10000, { ...L, visit: 2, lat: 1.362726, lng: 103.872693 }), bus(11 * MIN + 10000, { ...L, visit: 2, lat: 1.366977, lng: 103.87431 }))] });
  const rows = await t.rows();
  check("loop: the two calls are separate rows with different names", rows.length === 2 && rows[0].dest !== rows[1].dest && rows.map(r => mins(r.next)).sort().join() === "2,6", rows);
  const second = rows.find(r => mins(r.next) === 6);
  await t.page.evaluate(h => document.querySelector('#svcList a[href="' + h + '"]').click(), second ? second.href : rows[0].href); await wait(800);
  const v = await t.ids("heroTime", "t2", "hoursT");
  check("loop: the second call opens with only its own times", Math.abs(secs(v.heroTime) - 370) <= 6 && Math.abs(secs(v.t2) - 670) <= 6, v);
  check("loop: and its own timetable", /5:34\sAM.*1:26\sAM/.test(v.hoursT), v.hoursT);
  await t.close();
});

group("fields missing", async () => {
  const none = { dest: "", origin: "", visit: 0 };
  const t = await go({ feed: () => [svc("136", bus(8 * MIN, none)), svc("136", bus(3 * MIN + 20000, none))] });
  const rows = await t.rows(), tt = await t.page.evaluate(() => document.getElementById("otherList").textContent);
  check("no direction in the feed: one row that says so", rows.length === 1 && /direction/i.test(rows[0].dest) && mins(rows[0].next) === 3, rows);
  check("no direction in the feed: no guess about which direction isn't running", !/136/.test(tt), tt);
  await t.page.evaluate(() => document.querySelector("#svcList a").click()); await wait(800);
  const v = await t.ids("tSub", "heroTime", "t2", "hoursT");
  check("no direction in the feed: the ring shows the same buses and says so too", Math.abs(secs(v.heroTime) - 200) <= 6 && /direction/i.test(v.tSub), v);
  check("no direction in the feed: the timetable is qualified, not picked", /direction/i.test(v.hoursT) && t.errors.length === 0, [v.hoursT, t.errors]);
  await t.close();
});

group("odd replies", async () => {
  const t = await go({ hash: "#stop/66271", feed: () => [amk(), pgl()] });
  t.feed = () => ({ raw: { services: [null, 5, { no: null }, { junk: 1 }] } }); await t.refresh();
  const v = await t.ids("sFresh"), rows = await t.rows();
  check("a broken reply counts as a failure, so the old times aren't replaced or called live", /^Offline/.test(v.sFresh) && rows.length === 2, [v, rows.length]);
  await t.page.evaluate(() => { location.hash = "#%E0%A4%A"; }); await wait(600);
  check("a broken address opens Bus 10 with no script error", t.errors.length === 0 && await t.page.evaluate(() => !document.getElementById("viewHome").hidden), t.errors);
  await t.close();
});

const failed = await done();
await app.stop();
process.exit(failed ? 1 : 0);
