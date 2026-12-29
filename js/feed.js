// The live feed: reading a reply, how far it can be trusted, and asking for it at the right times. No page code: the network, the
// clock and what to do with an answer are all passed in, so the tests can run it with made-up ones.
import { API, POLL, RETRY, DUE, GRACE, STALE } from "./config.js";

export const alive = (list, now) => list.filter(b => b.at + GRACE > now);
// How many buses at the front have gone since the times in `before`: 1 when bus 2 has become bus 1. The best match of old and new times
// wins, and a bus only counts as gone if it was about due, so an estimate that moves is never taken for a new bus.
export function departed(before, list, now) {
  let best = 0, off = Infinity;
  for (let k = 0; k < before.length && k <= 2; k++) {
    if (k && before[k - 1] > now + 2 * DUE) break;
    const pairs = list.slice(0, before.length - k).map((b, i) => Math.abs(b.at - before[i + k]));
    if (!pairs.length) break;
    const avg = pairs.reduce((a, b) => a + b, 0) / pairs.length;
    if (avg < off) { off = avg; best = k; }
  }
  return best;
}
// How far a set of times can be trusted, the same everywhere: loading (nothing yet), fresh, updating (too old to call live),
// failed (the last refresh didn't work, so these are the last known times) or unavailable (failed, with nothing to show).
export function freshness({ at, failed }, now, limit = STALE) {
  if (!at) return failed ? "unavailable" : "loading";
  return failed ? "failed" : now - at > limit || at - now > 5000 ? "updating" : "fresh";
}
export const feedState = (app, now) => freshness({ at: app.fetchedAt, failed: app.failing }, now);

// Checks a reply before anything uses it. An answer that isn't a list of services counts as a failed refresh.
export function readFeed(d) {
  if (!d || !Array.isArray(d.services)) throw new Error("No services list");
  const list = d.services.filter(s => s && typeof s === "object" && s.no != null && String(s.no).trim());
  if (d.services.length && !list.length) throw new Error("No usable services");
  return list;
}
// One service's next buses, soonest first. dest and origin are stop codes; visit is 1 or 2 where a loop calls at a stop twice (0 if not given).
const stopCode = c => /^\w{4,6}$/.test(String(c ?? "")) ? String(c) : "";
export function bussesOf(s) {
  return [s.next, s.next2 ?? s.subsequent, s.next3]
    .filter(n => n && n.time)
    .map(n => ({ at: Date.parse(n.time), load: n.load, type: n.type, wab: n.feature === "WAB", gps: n.monitored === 1, lat: +n.lat || 0, lng: +n.lng || 0, dest: stopCode(n.destination_code), origin: stopCode(n.origin_code), visit: +n.visit_number || 0 }))
    .filter(b => b.at > 0)
    .sort((a, b) => a.at - b.at);
}
export const createAsk = fetch => async (code, signal) => {
  const r = await fetch(API + code, { cache: "no-store", signal });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return readFeed(await r.json());
};

// The stop on screen: every 15 s while the app is visible, 8 s after a failure. One request at a time, with 8 s for all of it (body
// included), so a reply that stalls halfway can't stop the polling. A reply for a stop that is no longer on screen is dropped, and
// the stop on screen is asked for at once.
export function createPoller({ app, ask, store, time, hidden, choose, answered, settled, limit = 8000 }) {
  let inflight = null, busy = false, again = false, timer = 0;
  async function poll() {
    const want = app.feedCode;
    clearTimeout(timer);
    if (!want) return;
    if (busy) { if (want !== inflight) again = true; return; }
    busy = true; inflight = want;
    const ctl = new AbortController();
    let cut = 0;
    try {
      const req = ask(want, ctl.signal);
      req.catch(() => {});
      const list = await Promise.race([req, new Promise((_, no) => { cut = setTimeout(() => { ctl.abort(); no(new Error("Timed out")); }, limit); })]);
      if (want === app.feedCode) {
        const before = app.buses[0] && app.buses[0].at;
        app.services = list; app.fetchedAt = time.now(); app.failing = false; choose();
        store.keepReply(want, app.fetchedAt, list);
        const moved = before && app.buses[0] ? Math.abs(app.buses[0].at - before) : 0;
        if (moved >= 30000 && moved < 240000) app.jumpAt = time.now();   // the estimate moved by 30 s or more: highlight the time briefly (a bigger change is a different bus)
      }
    } catch (e) {
      if (want === app.feedCode) {
        app.failing = true;
        const k = !app.fetchedAt && store.keptReply(want);
        if (k) { app.services = k.services; app.fetchedAt = k.at; }
        choose();
      }
    } finally { clearTimeout(cut); busy = false; inflight = null; settled(); }
    if (again || want !== app.feedCode) { again = false; return poll(); }
    try { answered(); } finally {
      clearTimeout(timer);
      if (!hidden() && app.feedCode) timer = setTimeout(poll, app.failing ? RETRY : POLL);
    }
  }
  return { poll, pause: () => clearTimeout(timer) };
}

// Saved stops show their next buses. While the Nearby list is open each one is asked for every 30 s, two at a time: the one that has
// waited longest goes first, with a head start for those on screen, so every saved stop gets its turn however many there are.
// Leaving Nearby, hiding the app or removing a stop drops what is on its way.
export function savedQueue({ list, ask, kept, seen, changed, time, every = 30000, width = 2, limit = 8000 }) {
  const got = new Map(), busy = new Map(), tried = new Map();   // got: { at, services, failed } per stop
  let on = false, timer = 0;
  const drop = code => { const b = busy.get(code); if (b) { busy.delete(code); tried.delete(code); b.abort(); } };
  function pump() {
    clearTimeout(timer);
    const codes = list();
    for (const c of [...busy.keys()]) if (!on || !codes.includes(c)) drop(c);
    for (const c of [...got.keys()]) if (!codes.includes(c)) { got.delete(c); tried.delete(c); }
    if (!on) return;
    const now = time.now(), left = c => (tried.get(c) || 0) + every - now, turn = c => left(c) - (seen(c) ? every / 2 : 0);
    const due = codes.filter(c => !busy.has(c) && left(c) <= 0).sort((a, b) => turn(a) - turn(b));
    while (busy.size < width && due.length) run(due.shift());
    const later = codes.filter(c => !busy.has(c)).map(left);
    if (busy.size < width && later.length) timer = setTimeout(pump, Math.max(250, Math.min(...later)));
  }
  async function run(code) {
    const ctl = new AbortController();
    let cut = 0, next;
    busy.set(code, ctl); tried.set(code, time.now());
    try {
      const req = ask(code, ctl.signal);
      req.catch(() => {});
      const services = await Promise.race([req, new Promise((_, no) => { cut = setTimeout(() => { no(new Error("Timed out")); ctl.abort(); }, limit); })]);
      next = { at: time.now(), services, failed: false };
    } catch (e) { next = { ...(got.get(code)?.services ? got.get(code) : kept(code) || {}), failed: true }; }
    clearTimeout(cut);
    if (busy.get(code) !== ctl) return;   // dropped meanwhile
    busy.delete(code);
    if (list().includes(code)) { got.set(code, next); changed(code, next); }   // not if it was removed meanwhile
    pump();
  }
  return {
    get: code => got.get(code) || {},
    start() { on = true; pump(); },
    stop() { on = false; pump(); },
    again() { tried.clear(); if (on) pump(); },   // the connection is back: ask for all of them now
  };
}
