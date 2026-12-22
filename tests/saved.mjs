// Saved stops: are the times on them honest about their age, does every one get its turn, and did saving really work?
import { suite, open, start, bus, svc, wait, MIN } from "./kit.mjs";
const { check, group, done } = suite("saved"), app = await start(8772);
const CODES = ["82079", "82071", "66271", "82069", "82061", "82051", "82059", "82049", "82041", "81181", "81189", "81171", "81179", "81161", "81169", "81151", "81159", "81141", "81149", "81131"];
const list = n => ({ "bus10.saved": JSON.stringify(CODES.slice(0, n)) });
const times = () => [svc("10", bus(5 * MIN + 30000), bus(15 * MIN + 30000)), svc("31", bus(9 * MIN + 30000, { dest: "52009" }))];
const go = (o = {}) => open(app.browser, app.base, { hash: "#near", deny: true, feed: times, storage: list(1), ...o });
const saved = t => t.page.evaluate(() => [...document.querySelectorAll("#savedList a")].map(a => { const e = a.querySelector(".etas"); return { code: a.getAttribute("href").slice(6), text: e.textContent.replace(/\s+/g, " ").trim(), chips: e.querySelectorAll(".eta").length, grey: e.classList.contains("old"), label: a.getAttribute("aria-label") || a.textContent }; }));
const asked = t => [...new Set(t.calls.map(c => c.id))];
const hide = (t, on) => t.page.evaluate(on => { Object.defineProperty(document, "hidden", { get: () => on, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, on);

group("freshness: fail, fail again, recover", async () => {
  const t = await go();
  let s = (await saved(t))[0];
  check("saved times: fresh ones look normal", s.chips === 2 && !s.grey && !/last known|updat/i.test(s.text), s);
  t.feed = () => ({ status: 503 }); await t.refresh();
  s = (await saved(t))[0];
  check("saved times: one failed refresh marks them Last known at once, with their age, and keeps them", s.chips === 2 && s.grey && /Last known, \d+ s ago/.test(s.text) && /last known/i.test(s.label), s);
  await t.jump(3 * MIN); await t.refresh();
  s = (await saved(t))[0];
  check("saved times: after more failures the age keeps growing from the last good answer", s.grey && /Last known, 3 min ago/.test(s.text), s);
  await t.jump(20 * MIN);
  s = (await saved(t))[0];
  check("saved times: when every kept bus has gone, it doesn't claim there are no buses", s.chips === 0 && !/No buses/.test(s.text) && /Can't get live times/.test(s.text), s);
  t.feed = () => ({ raw: { services: "x" } }); await t.refresh();
  check("saved times: a broken reply doesn't count as recovery", /Can't get live times/.test((await saved(t))[0].text), await saved(t));
  t.feed = times; await t.refresh();
  s = (await saved(t))[0];
  check("saved times: a good answer clears it", s.chips === 2 && !s.grey && !/last known|can't/i.test(s.text + s.label), s);
  check("saved times: no script errors", t.errors.length === 0, t.errors);
  await t.close();
});
group("freshness: nothing to show yet, and kept replies", async () => {
  const t = await go({ feed: () => ({ hang: true }) });
  check("saved times: while waiting for the first answer it says so", (await saved(t))[0].text === "Getting live times", await saved(t));
  t.feed = () => ({ status: 500 });
  await t.close();
  const u = await go({ feed: () => ({ status: 500 }) });
  check("saved times: no answer and nothing kept says so", (await saved(u))[0].text === "Can't get live times", await saved(u));
  await u.close();
  const now = Date.now(), kept = age => ({ ...list(1), "bus10.last": JSON.stringify({ 82079: { at: now - age, services: [{ no: "10", next: { time: new Date(now + 6 * MIN).toISOString(), destination_code: "16009", visit_number: 1, monitored: 1, load: "SEA", type: "DD" } }] } }) });
  const v = await go({ feed: () => ({ status: 500 }), storage: kept(4 * MIN) }), s = (await saved(v))[0];
  check("saved times: a reply kept from earlier shows as Last known with its real age", s.chips === 1 && s.grey && /Last known, 4 min ago/.test(s.text), s);
  await v.close();
  const w = await go({ feed: () => ({ status: 500 }), storage: kept(11 * MIN) });
  check("saved times: a kept reply over 10 min old is not used", (await saved(w))[0].text === "Can't get live times", await saved(w));
  await w.close();
});
group("freshness: age limit", async () => {
  const t = await go();
  t.feed = () => ({ hang: true });
  await t.jump(85000); let s = (await saved(t))[0];
  check("saved times: 87 s old still counts as fresh", !s.grey, s);
  await t.jump(8000); s = (await saved(t))[0];
  check("saved times: 95 s old is greyed and gives its age", s.grey && /ago/.test(s.text), s);
  await t.close();
});

for (const n of [0, 1, 8, 9, 20]) group("queue of " + n, async () => {
  const t = await go({ storage: list(n), feed: () => ({ delay: 60, services: times() }) });
  await wait(n > 9 ? 900 : 300);
  const s = await saved(t);
  check(`queue: all ${n} saved stops get their times`, asked(t).length === n && s.length === n && s.every(x => x.chips === 2), [asked(t).length, s.filter(x => x.chips !== 2)]);
  check(`queue: never more than 2 requests at once with ${n} saved`, t.most <= 2, t.most);
  if (n === 9) {
    const before = t.calls.length; await wait(30500);   // the real wait: the queue runs on the phone's own timer
    const again = t.calls.slice(before).map(c => c.id);
    check("queue: 30 s later every stop is asked again, once each", again.length === 9 && new Set(again).size === 9, again);
  }
  await t.close();
});
group("queue: slow and failing stops", async () => {
  const t = await go({ storage: list(9), feed: id => id === "82079" ? { hang: true } : id === "82071" ? { status: 500 } : times() });
  await wait(600);
  const s = await saved(t);
  check("queue: one stop that hangs and one that fails don't hold up the rest", s.filter(x => x.chips === 2).length === 7 && s.find(x => x.code === "82071").text === "Can't get live times", s.map(x => [x.code, x.text]));
  await wait(7600);
  check("queue: a stop that never answers is given up on after 8 s", (await saved(t)).find(x => x.code === "82079").text === "Can't get live times", (await saved(t))[0]);
  await t.close();
});
group("queue: leaving, hiding, removing, adding", async () => {
  const slow = () => ({ delay: 500, services: times() });
  const t = await go({ storage: list(9), feed: slow });
  t.feed = () => ({ hang: true }); await wait(700);   // now two answers are certainly on their way
  await t.hash("#", 700);
  const n = t.calls.filter(c => c.id !== "82071").length; await wait(900);
  check("queue: leaving Nearby stops it, and drops what was on its way", t.calls.filter(c => c.id !== "82071").length === n && t.calls.some(c => c.dropped), [n, t.calls.map(c => [c.id, c.dropped])]);
  t.feed = times; await t.hash("#near", 1200);
  check("queue: coming back finishes the list", (await saved(t)).every(x => x.chips === 2), await saved(t));
  t.feed = slow; await hide(t, true); await t.jump(31000);
  const h = t.calls.length; await wait(700);
  check("queue: nothing is asked while the app is hidden", t.calls.length === h, t.calls.length - h);
  t.feed = times; await hide(t, false); await wait(900);
  check("queue: it carries on when the app is back", t.calls.length >= h + 9, t.calls.length - h);
  await t.close();
  const u = await go({ storage: list(3), feed: id => id === "82071" ? { delay: 1800, services: times() } : times() });
  await u.hash("#stop/82071", 700); await u.page.click("#star"); await u.hash("#near", 2200);
  const s = await saved(u), last = await u.page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("bus10.last") || "{}")));
  check("queue: a stop removed while its answer was on the way is gone, with no errors", s.map(x => x.code).join() === "82079,66271" && u.errors.length === 0, [s, u.errors, last]);
  await u.hash("#stop/82061", 500); await u.page.click("#star"); await u.hash("#near", 900);
  check("queue: a stop added later gets its times", (await saved(u)).find(x => x.code === "82061")?.chips === 2, await saved(u));
  await u.close();
});

const quota = () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__full && k === "bus10.saved") throw new DOMException("full", "QuotaExceededError"); return set.call(this, k, v); }; };
const star = t => t.page.evaluate(() => ({ on: document.getElementById("star").getAttribute("aria-pressed"), stored: (() => { try { return localStorage.getItem("bus10.saved"); } catch (e) { return "blocked"; } })(), msg: (document.getElementById("toast") || { textContent: "" }).textContent, live: (document.getElementById("toast") || document.body).getAttribute("role"), focus: document.activeElement.id }));
group("saving: storage full", async () => {
  const t = await go({ hash: "#stop/82079", storage: {}, init: quota });
  await t.page.evaluate(() => { window.__full = true; }); await t.page.focus("#star"); await t.page.keyboard.press("Enter"); await wait(200);
  let s = await star(t);
  check("saving fails: the star stays empty and it says why", s.on === "false" && s.stored === null && s.msg === "Couldn't save this stop on this device.", s);
  check("saving fails: the message is announced and focus stays on the star", s.live === "status" && s.focus === "star", s);
  await t.page.evaluate(() => { window.__full = false; }); await t.page.click("#star"); await wait(200);
  s = await star(t);
  check("saving works again: star on, stored, message gone", s.on === "true" && s.stored === '["82079"]' && s.msg === "", s);
  await t.page.evaluate(() => { window.__full = true; }); await t.page.click("#star"); await wait(200);
  s = await star(t);
  check("removing fails: the star stays on, the list is unchanged, and it says so", s.on === "true" && s.stored === '["82079"]' && s.msg === "Couldn't remove this stop on this device.", s);
  await t.page.reload({ waitUntil: "load" }); await wait(700);
  s = await star(t);
  check("after reopening, the star matches what is stored", s.on === "true" && s.stored === '["82079"]', s);
  await t.page.click("#star"); await wait(200); s = await star(t);
  check("removing works: star off and stored", s.on === "false" && s.stored === "[]", s);
  await t.close();
});
group("saving: storage blocked", async () => {
  const t = await go({ hash: "#stop/82079", storage: {}, init: () => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); } });
  await t.page.click("#star"); await wait(200);
  const s = await star(t);
  check("storage blocked: the app still runs, the star stays empty and it says why", s.on === "false" && /Couldn't save/.test(s.msg) && t.errors.length === 0 && (await t.rows()).length === 2, [s, t.errors]);
  await t.close();
});
group("saving: damaged list", async () => {
  for (const [bad, want] of [["{oops", ""], ['{"a":1}', ""], ["null", ""], ['["82079",82071,"82079","x",null,"82071"]', "82079,82071"]]) {
    const t = await go({ storage: { "bus10.saved": bad } });
    const s = await saved(t);
    check("damaged saved list " + bad + ": opens with only the valid stops", s.map(x => x.code).join() === want && t.errors.length === 0, [s.map(x => x.code), t.errors]);
    await t.close();
  }
  const t = await go({ storage: { "bus10.last": '{"82079":{"at":"soon","services":[1,null]},"82071":7}' }, feed: () => ({ status: 500 }), hash: "#stop/82079" });
  check("damaged kept replies are ignored", /^Can't reach/.test((await t.ids("sFresh")).sFresh) && t.errors.length === 0, [await t.ids("sFresh"), t.errors]);
  await t.close();
});

const failed = await done(4);
await app.stop();
process.exit(failed ? 1 : 0);
