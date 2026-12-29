// The parts that need no browser: directions, freshness, timetable, storage, the saved-stop queue, and how the files fit together.
import { ROOT } from "./serve.mjs";
import { suite, wait } from "./kit.mjs";
import fs from "fs";
import path from "path";
const { check, group, done } = suite("unit"), load = f => import("file://" + ROOT + "/js/" + f), json = f => JSON.parse(fs.readFileSync(ROOT + "/" + f, "utf8"));
const [feed, R, T, store, nav, geo, D] = await Promise.all(["feed.js", "routes.js", "timetable.js", "storage.js", "navigation.js", "geo.js", "data.js"].map(f => load(f).catch(e => ({ error: String(e) }))));
const data = D.createData(async f => json(f));
await Promise.all([data.loadStops(), data.loadServices(), data.loadFirstLast(), data.loadShapes()]);
const routes = R.createRoutes(data), tt = T.createTimetable(data, routes), at = s => Date.parse(s + "+08:00");
const entry = (no, ...b) => ({ no, next: null, ...Object.fromEntries(b.map((x, i) => [["next", "next2", "next3"][i], { time: "2026-12-22T10:0" + (i + 1) + ":00+08:00", destination_code: x[0], origin_code: x[1], visit_number: x[2], monitored: 1 }])) });

group("directions", async () => {
  const { callFor, variantsAt, boardable, wayText } = routes, call = (no, code, dest, origin, visit = 1) => callFor(no, code, { dest, origin, visit });
  check("call: 136 at 66271 by its last stop", call("136", "66271", "65009").d !== call("136", "66271", "54009").d, null);
  check("call: a short trip that starts elsewhere keeps its direction", R.sameCall(call("136", "66271", "65009", "54999"), call("136", "66271", "65009", "54009")), null);
  check("call: a loop's visits are two places on the route", call("315", "66271", "66009", "66009", 1).i === 6 && call("315", "66271", "66009", "66009", 2).i === 24, null);
  check("call: a loop with no visit number is not guessed", call("315", "66271", "66009", "66009", 0) === null, null);
  check("call: 358's two loops look the same in the feed, so neither is picked", call("358", "77191", "77009", "77009") === null && boardable("358", "77191").length === 2, boardable("358", "77191"));
  check("call: a bus that says the other direction isn't given this one's", call("10", "82071", "75009") === null && call("10", "82071", "16009").d === 0, null);
  const v = variantsAt([entry("136", ["54009", "65009", 1]), entry("136", ["65009", "54009", 1])], "66271"), w = variantsAt([entry("136", ["65009", "54009", 1]), entry("136", ["54009", "65009", 1])], "66271");
  check("variants: the same whatever the feed's order", v.length === 2 && v.map(x => x.id).sort().join() === w.map(x => x.id).sort().join(), [v, w]);
  const m = variantsAt([entry("358", ["77009", "77009", 1]), entry("358", ["77009", "77009", 1], ["77009", "77009", 1])], "77191");
  check("variants: two the feed can't tell apart become one that says so", m.length === 1 && m[0].mixed && /direction not given/.test(wayText("358", "77191", m[0])), m);
  // Every stop where a service can be caught more than one way: each way has its own address and its own name.
  let ways = 0; const bad = [];
  for (const no of Object.keys(data.svc)) for (const code of new Set(data.svc[no].routes.flat())) {
    const list = routes.waysAt(no, code, []); if (list.length < 2) continue; ways++;
    if (new Set(list.map(R.wayId)).size !== list.length || new Set(list.map(o => wayText(no, code, o))).size !== list.length) bad.push(no + "@" + code);
  }
  check(`directions: of ${ways} stops with more than one way, each has its own address and name`, ways > 100 && bad.length === 0, bad);
  const choose = (want, services, ctx = {}) => routes.chooseRide({ ctx: { stop: { code: "66271" }, bus: "136", want, ...ctx }, pin: null, services, asked: true });
  check("ring: a direction with no live bus stays empty", choose({ dest: "65009", visit: 1 }, [entry("136", ["54009", "65009", 1])]).ride.v === null, null);
  const home = { stop: { code: "82071" }, bus: "10", home: true };
  check("home: bus 10 with its fields missing still shows", !!choose({ dest: "16009", visit: 1 }, [entry("10", ["", "", 0])], home).ride.v, null);
  check("home: a bus 10 trip cut short still shows", !!choose({ dest: "16009", visit: 1 }, [entry("10", ["10009", "75009", 1])], home).ride.v, null);
});

group("freshness", async () => {
  const f = (at, failed, now, limit) => feed.freshness({ at, failed }, now, limit);
  check("freshness: all five states", [f(0, false, 9), f(0, true, 9), f(1000, false, 2000), f(1000, false, 99000), f(1000, true, 2000)].join() === "loading,unavailable,fresh,updating,failed", null);
  check("freshness: exactly at the limit is still fresh, 1 ms over isn't", f(1000, false, 46000) === "fresh" && f(1000, false, 46001) === "updating" && f(1000, false, 91000, 90000) === "fresh" && f(1000, false, 91001, 90000) === "updating", null);
  check("freshness: a time in the future (clock changed) isn't live", f(100000, false, 1000) === "updating", f(100000, false, 1000));
  const bad = d => { try { feed.readFeed(d); return false; } catch (e) { return true; } };
  check("replies: only a real list of services is accepted", [null, {}, { services: "x" }, { services: [null, 1, {}] }].every(bad) && feed.readFeed({ services: [] }).length === 0 && feed.readFeed({ services: [null, { no: 5 }] }).length === 1, null);
});

group("a bus leaves", async () => {
  const M = 60000, now = at("2026-12-22T10:00:00"), was = [0.5, 10, 22].map(m => now + m * M), list = (...m) => m.map(x => ({ at: now + x * M })), left = (...m) => feed.departed(was, list(...m), now);
  check("leaves: the next bus takes its place, also when its estimate moved", left(10, 22, 34) === 1 && left(11.5, 21, 34) === 1 && left(10) === 1, [left(10, 22, 34), left(11.5, 21, 34), left(10)]);
  check("leaves: nothing has left when the times are the same or a little off", left(0.5, 10, 22) === 0 && left(1.5, 11, 23) === 0 && left(0, 9.5) === 0, null);
  check("leaves: two at once", feed.departed([0.2, 0.8, 15].map(m => now + m * M), list(15.2, 25), now) === 2, null);
  check("leaves: a bus that wasn't due hasn't left, its estimate moved", feed.departed([8, 18].map(m => now + m * M), list(18, 28), now) === 0, null);
  check("leaves: no times before or after", feed.departed([], list(3), now) === 0 && feed.departed(was, [], now) === 0, null);
});

group("timetable", async () => {
  const P = routes.callFor("136", "66271", { dest: "65009" }), show = (code, no, call, when) => tt.timetable(code, no, call, at(when)), mm = x => x && x.map(T.fmtMin).join(" - ").replace(/\s/g, " ");
  check("timetable: 136 at 66271 towards Punggol", mm(show("66271", "136", P, "2026-12-22T12:00").today) === "6:04 AM - 11:49 PM", show("66271", "136", P, "2026-12-22T12:00"));
  const u = show("66271", "136", null, "2026-12-22T12:00");
  check("timetable: with no known direction, the widest span and not sure", !u.sure && mm(u.today) === "6:04 AM - 12:27 AM", u);
  const A = routes.callFor("136", "66271", { dest: "54009" });
  check("timetable: 12:20 AM still belongs to last night, with the last bus near", (x => x.running && x.lastAt === 27 && x.kind === 0)(show("66271", "136", A, "2026-12-23T00:20")), show("66271", "136", A, "2026-12-23T00:20"));
  check("timetable: Punggol's last bus has gone by then", !show("66271", "136", P, "2026-12-23T00:20").running, null);
  check("timetable: unknown direction isn't called closed while one may still run", show("66271", "136", null, "2026-12-23T00:20").running, null);
  const h = (w) => show("82071", "10", routes.callFor("10", "82071", { dest: "16009" }), w);
  check("timetable: after midnight on Saturday uses Friday night's last bus, then Saturday's first", h("2026-12-26T03:00").next.days === 0 && h("2026-12-26T03:00").kind === 1 && !h("2026-12-26T03:00").running, h("2026-12-26T03:00"));
  check("timetable: slack is 10 min before the first bus, 5 after the last", !h("2026-12-22T05:30").running && h("2026-12-22T05:31").running && h("2026-12-22T23:45").running && !h("2026-12-22T23:46").running, null);
  check("timetable: Friday 25 Dec says public holidays may differ; a plain Sunday doesn't", /Public holidays may differ/.test(T.basis(h("2026-12-25T12:00"))) && T.basis(h("2026-12-27T12:00")) === "Sunday timetable", [T.basis(h("2026-12-25T12:00")), T.basis(h("2026-12-27T12:00"))]);
  check("timetable: Sunday night looks ahead to a weekday, which may be a holiday", /Public holidays/.test(T.basis(h("2026-12-27T23:58"))) && /^tomorrow at/.test(T.nextText(h("2026-12-27T23:58"))), T.nextText(h("2026-12-27T23:58")));
});

group("storage", async () => {
  const mem = (m = {}, full) => ({ getItem: k => m[k] ?? null, setItem: (k, v) => { if (full) throw new Error("full"); m[k] = v; }, m }), time = { now: () => 1e12 };
  check("storage: a silent failure to save counts as a failure", store.createStore(() => ({ getItem: () => null, setItem() {} }), time).writeSaved(["82071"]) === false, null);
  const good = [{ no: "10" }], k = a => store.createStore(() => mem({ "bus10.last": JSON.stringify({ 82071: { at: 1e12 - a, services: good } }) }), time).keptReply("82071");
  check("storage: kept replies are used under 10 min, never from the future", !!k(599000) && !k(600000) && !k(-60000), [k(599000), k(600000), k(-60000)]);
  const s = mem({ "bus10.saved": '["82071"]' }), st = store.createStore(() => s, time);
  for (let i = 0; i < 14; i++) st.keepReply(String(10000 + i), 1e12 + i, good);
  check("storage: same places as before (bus10.saved, bus10.last), 10 replies at most", st.readSaved().join() === "82071" && Object.keys(JSON.parse(s.m["bus10.last"])).length === 10, Object.keys(s.m));
});

group("saved-stop queue", async () => {
  const run = (codes, ask, o = {}) => { const s = { codes, log: [], active: 0, most: 0, got: {} }; s.q = feed.savedQueue({ list: () => s.codes, kept: () => null, seen: () => false, time: { now: () => Date.now() }, every: 120, limit: 60, changed: (c, x) => { s.got[c] = x; }, ask: async (c, sig) => { s.log.push(c); s.most = Math.max(s.most, ++s.active); try { return await ask(c, sig); } finally { s.active--; } }, ...o }); return s; };
  const many = Array.from({ length: 30 }, (_, i) => "c" + i), quick = () => wait(4).then(() => []);
  const a = run(many, quick); a.q.start(); await wait(560); a.q.stop();
  const n = many.map(c => a.log.filter(x => x === c).length);
  check("queue: with 30 stops over several rounds, all get the same number of turns (give or take one)", Math.max(...n) - Math.min(...n) <= 1 && Math.min(...n) >= 2 && a.most === 2, [n, a.most]);
  const b = run(many, quick, { seen: c => +c.slice(1) >= 25 }); b.q.start(); await wait(30);
  check("queue: stops on screen go first", b.log.slice(0, 5).sort().join() === "c25,c26,c27,c28,c29", b.log.slice(0, 6));
  await wait(500); b.q.stop();
  check("queue: and the ones off screen still get theirs", many.every(c => b.log.includes(c)), null);
  const c = run(["x", "y", "z"], () => new Promise(() => {})); c.q.start(); await wait(90); c.q.stop();
  check("queue: requests that never end, even when cancelled, free their place", c.got.x?.failed && c.got.y?.failed && c.log.includes("z"), [c.got, c.log]);
  const d = run(["x", "y"], () => wait(30).then(() => [])); d.q.start(); d.codes = ["y"]; await wait(50); d.q.stop();
  check("queue: an answer for a stop removed meanwhile is dropped", !d.got.x && !!d.got.y && !("at" in d.q.get("x")), d.got);
  let aborted = 0; const e = run(["x", "y"], (_, sig) => new Promise((_, no) => sig.addEventListener("abort", () => { aborted++; no(new Error("abort")); }))); e.q.start(); await wait(5); e.q.stop(); await wait(10);
  check("queue: stopping cancels what is on its way, without marking it failed", aborted === 2 && !e.got.x && !e.got.y, [aborted, e.got]);
});

group("addresses", async () => {
  const p = h => JSON.stringify(nav.parseRoute(h)), same = (h, o) => check("address " + (h || "(none)"), p(h) === JSON.stringify(o), p(h));
  same("", { view: "home" }); same("#near", { view: "near" }); same("#bus/43e", { view: "route", bus: "43e" });
  same("#stop/82079", { view: "stop", code: "82079", want: null }); same("#stop/82079/31", { view: "bus", code: "82079", bus: "31", want: null });
  same("#stop/66271/136/65009", { view: "bus", code: "66271", bus: "136", want: { dest: "65009", visit: 1 } });
  same("#stop/66271/315/66009.2", { view: "bus", code: "66271", bus: "315", want: { dest: "66009", visit: 2 } });
  same("#stop/66271/136/-", { view: "bus", code: "66271", bus: "136", want: { dest: "", visit: 1 } }); same("#%E0%A4%A", { view: "home" }); same("#stop/1", { view: "home" });
});

group("files", async () => {
  const graph = {}, walk = f => { if (graph[f]) return; graph[f] = [...fs.readFileSync(ROOT + "/js/" + f, "utf8").matchAll(/^import .*? from "\.\/(.+?)";/gm)].map(m => m[1]); graph[f].forEach(walk); };
  walk("app.js");
  const loop = (f, seen = []) => seen.includes(f) ? [...seen, f] : graph[f].map(x => loop(x, [...seen, f])).find(Boolean);
  check("files: no module imports itself in a circle", !loop("app.js"), loop("app.js"));
  const want = [...Object.keys(graph)].sort().join(), html = fs.readFileSync(ROOT + "/index.html", "utf8"), sw = fs.readFileSync(ROOT + "/sw.js", "utf8"), code = [...sw.match(/const CODE = \[([^\]]*)\]/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  check("files: every module on disk is used", fs.readdirSync(ROOT + "/js").sort().join() === want, fs.readdirSync(ROOT + "/js"));
  check("files: sw.js saves the page, the styles and every module", code.sort().join() === ["css/app.css", "index.html", ...want.split(",").map(f => "js/" + f)].sort().join(), code);
  check("files: index.html asks for every module early", [...html.matchAll(/modulepreload" href="js\/([^"]+)"/g)].map(m => m[1]).sort().join() === want, null);
  const pure = ["config.js", "geo.js", "format.js", "feed.js", "routes.js", "timetable.js", "storage.js", "data.js"].filter(f => /\b(document|window|localStorage|navigator)\b\.?[\w(]/.test(fs.readFileSync(ROOT + "/js/" + f, "utf8").replace(/\/\/.*$/gm, "")));
  check("files: the sums, feed and storage never touch the page", pure.length === 0, pure);
  const unused = Object.keys(graph).flatMap(f => { const t = fs.readFileSync(ROOT + "/js/" + f, "utf8"); return [...t.matchAll(/^import \{ (.*?) \} from/gm)].flatMap(m => m[1].split(", ")).filter(n => t.split(new RegExp("(?<![\\w$.])" + n.replace("$", "\\$") + "(?![\\w$])")).length < 3).map(n => f + ":" + n); });
  check("files: nothing is imported and not used", unused.length === 0, unused);
});

process.exit(await done(7) ? 1 : 0);
