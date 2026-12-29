// The Nearby tab: saved stops with their live times, bus search, and the closest stops. Also the star that saves a stop.
import { HOME, SAVED_STALE } from "./config.js";
import { $, el, setText, swap, tell, CHEV } from "./dom.js";
import { km, hasPos } from "./geo.js";
import { ago, dist, byNo, mins } from "./format.js";
import { alive, freshness, savedQueue } from "./feed.js";
import { appear, rise, play } from "./motion.js";

export function createNearView({ app, data, routes, store, ask, time, hidden }) {
  const { variantsAt, placeName } = routes;
  let locState = "idle";
  // The star changes only once the list is stored. If it can't be stored, everything stays as it was and a message says so.
  function toggleSaved() {
    const c = app.route.code, on = app.saved.includes(c), stored = store.readSaved();
    if (!c) return;
    const next = on ? stored.filter(x => x !== c) : [...stored.filter(x => x !== c), c];
    if (store.writeSaved(next)) { app.saved = next; tell(""); } else tell(on ? "Couldn't remove this stop on this device." : "Couldn't save this stop on this device.");
    drawStar();
  }
  function drawStar() {
    const on = app.route.view === "stop" && app.saved.includes(app.route.code);
    $("star").setAttribute("aria-pressed", String(on));
    $("star").setAttribute("aria-label", on ? "Remove from saved stops" : "Save this stop");
  }
  function locate() {
    if (!navigator.geolocation) { locState = "none"; drawNear(); return; }
    locState = "finding"; $("locate").classList.add("busy"); drawNear();
    navigator.geolocation.getCurrentPosition(
      p => { app.here = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; locState = "ok"; $("locate").classList.remove("busy"); play($("locate").firstElementChild, [{ transform: "scale(.7) rotate(-20deg)" }, { transform: "scale(1.12)", offset: .5 }, {}], { duration: 420 }); drawNear(); },
      e => { locState = e && e.code === 1 ? "denied" : "error"; $("locate").classList.remove("busy"); drawNear(); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }
  // Placeholder rows while the closest stops are on their way.
  const waiting = () => { $("nearWait").hidden = !!$("q").value.trim() || !!app.here || !(locState === "finding" || !data.stops && locState !== "denied"); };
  function drawNear() {
    waiting();
    if (!data.stops) { setText($("nearNote"), "Loading bus stops"); data.loadStops().then(drawNear, () => { $("nearWait").hidden = true; setText($("nearNote"), "Couldn't load the list of bus stops. Check your connection and try again."); }); return; }
    const q = $("q").value.trim().toLowerCase().replace(/\s+/g, " ");
    let items = q ? data.stops.filter(s => q.split(" ").every(w => s.key.includes(w))) : app.here ? data.stops : [];
    items = items.map(s => ({ s, d: app.here ? km(app.here, s) * 1000 : 0 }));
    items.sort(app.here ? (a, b) => a.d - b.d : (a, b) => a.s.name.localeCompare(b.s.name));
    items = items.slice(0, q ? 30 : 15);
    setText($("nearSub"), q ? (app.here ? "Search results, closest first" : "Search results") : app.here ? "Closest to you" + (app.here.acc > 150 ? ", location is rough (" + dist(app.here.acc) + ")" : "") : "Closest to where you are");
    const msg = { finding: "Finding your location", denied: "Location is off for this app. Turn it on in Settings > Privacy & Security > Location Services > Safari Websites, or search above.", error: "Couldn't get your location. Tap the arrow to try again, or search above.", none: "This browser can't share its location. Search above." }[locState];
    // A bus number ("10", "43e", "bus 10") also lists matching buses above the stops; each opens that bus's route.
    const bq = q.replace(/^bus\s*/, ""), wantBus = /^\d{1,3}[a-z]{0,2}$/.test(bq);
    if (wantBus && !data.svc) data.loadServices().then(() => { if (app.route.view === "near") drawNear(); }, () => {});
    const hits = wantBus && data.svc ? busesLike(bq) : [];
    $("busBox").hidden = !hits.length;
    swap($("busList"), hits.map(busRow));
    setText($("nearNote"), q && !items.length ? (hits.length ? "" : "No stops or buses match \"" + $("q").value.trim() + "\".") : !q && !app.here ? msg || "" : "");
    const none = !$("nearList").children.length;
    swap($("nearList"), items.map(i => stopLink(i, true)));
    if (none && !q) rise($("nearList").children);   // only when they first turn up, never while typing
    // Saved stops sit above the nearest ones; a search shows only its results.
    $("savedBox").hidden = !!q;
    setText($("nearCap"), q ? "Results" : "Nearby");
    if (!q) {
      savedEls.clear();
      swap($("savedList"), app.saved.map(c => { const s = data.stops.byCode[c] || { code: c, lat: 0, lng: 0, name: "Stop " + c, road: "" }; return stopLink({ s, d: app.here && hasPos(s) ? km(app.here, s) * 1000 : null }, false, true); }));
      $("savedNote").hidden = app.saved.length > 0;
      paintSaved(time.now());
    }
  }
  function busesLike(bq) {
    const keys = Object.keys(data.svc), exact = keys.filter(k => k.toLowerCase() === bq);
    return [...exact, ...keys.filter(k => k.toLowerCase().startsWith(bq) && !exact.includes(k)).sort(byNo)].slice(0, 5);
  }
  function busRow(key) {
    const sv = data.svc[key], li = el("li"), a = el("a", "row"), rt = el("span", "rt");
    let sub = sv.routes.length > 1 ? "Both directions, " + sv.routes[0].length + " stops" : sv.routes[0].length + " stops";
    if (app.here && data.stops) {
      let best = null, bd = Infinity;
      sv.routes.forEach(r => r.forEach(c => { const p = data.stops.byCode[c]; if (p) { const m = km(app.here, p) * 1000; if (m < bd) { bd = m; best = p; } } }));
      if (best) sub = "Closest stop: " + best.name + ", " + dist(bd);
    }
    a.href = "#bus/" + encodeURIComponent(key);
    rt.append(el("b", "", sv.name), el("span", "num", sub));
    a.append(el("span", "badge num", key), rt); a.insertAdjacentHTML("beforeend", CHEV);
    li.append(a); return li;
  }
  const savedEls = new Map(), arrived = new Set();   // arrived: saved stops whose first times have made their entrance
  const inSight = code => { const e = savedEls.get(code); if (!e) return false; const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const queue = savedQueue({ list: () => app.saved, ask, time, kept: store.keptReply, seen: inSight, changed: (code, x) => { if (!x.failed) store.keepReply(code, x.at, x.services); paintSaved(time.now()); } });
  // The next buses at each saved stop, soonest first: up to four, then "+2 more". Greyed, with their age in words, once the last
  // refresh failed or they are over 90 s old.
  function paintSaved(now) {
    savedEls.forEach((e, code) => {
      const got = queue.get(code), state = freshness(got, now, SAVED_STALE), old = !!got.services && state !== "fresh";
      const next = got.services ? variantsAt(got.services, code).map(v => ({ v, b: alive(v.buses, now)[0] })).filter(x => x.b).sort((a, b) => a.b.at - b.b.at)
        .filter((x, i, all) => all.findIndex(y => y.v.no === x.v.no && y.v.dest === x.v.dest) === i) : [];   // a loop's two calls share one chip: the sooner
      const kids = next.slice(0, 4).map(({ v, b }) => {
        const c = el("span", "eta num"), t = mins(b, now), way = next.filter(x => x.v.no === v.no).length > 1 && placeName(v.dest);
        c.append(el("b", "", v.no), ...(way ? [el("i", "", way), " "] : []), t === "Now" ? "Now" : t + " min"); return c;
      });
      if (next.length > 4) kids.push(el("span", "more", "+" + (next.length - 4) + " more"));
      const note = !next.length ? (state === "fresh" ? "No buses right now" : state === "failed" || state === "unavailable" ? "Can't get live times" + (got.at ? ", last update " + ago(now - got.at) : "") : "Getting live times")
        : state === "failed" ? "Last known, " + ago(now - got.at) : state === "updating" ? "Updating, last update " + ago(now - got.at) : "";
      if (note) kids.push(el("span", "msg", note));
      const key = state + kids.map(k => k.textContent).join("|");
      if (e.dataset.key === key) return;
      e.dataset.key = key; e.classList.toggle("old", old); e.replaceChildren(...kids);
      if (next.length && !arrived.has(code)) { arrived.add(code); kids.forEach((k, i) => appear(k, i * 45)); }
      e.closest("a").setAttribute("aria-label", [e.dataset.name, ...next.slice(0, 4).map(({ v, b }) => { const t = mins(b, now), w = placeName(v.dest); return "bus " + v.no + (w ? " to " + w : "") + " " + (t === "Now" ? "now" : t + " min"); }), note].filter(Boolean).join(", "));
    });
  }
  function stopLink({ s, d }, marks, live) {
    const li = el("li"), a = el("a", "row"), rt = el("span", "rt"), rd = el("span", "rd"), name = el("b", "", s.name), sub = el("span", "num", (s.road ? s.road + " · " : "") + s.code);
    a.href = "#stop/" + s.code;
    if (marks && s.code === HOME.stop.code) sub.prepend(el("span", "tag", "Your stop"));
    if (marks && app.saved.includes(s.code)) name.insertAdjacentHTML("beforeend", '<svg class="mini" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="saved"><path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/></svg>');
    rt.append(name, sub);
    if (live) { const e = el("span", "etas"); e.dataset.key = ""; e.dataset.name = s.name + ", stop " + s.code + (app.here && d != null ? ", " + dist(d) + " away" : ""); rt.append(e); savedEls.set(s.code, e); }
    if (app.here && d != null) { rd.append(el("b", "num", dist(d))); if (d < 3000) rd.append(el("small", "num", Math.max(1, Math.round(d / 80)) + " min walk")); }
    a.append(rt, rd); a.insertAdjacentHTML("beforeend", CHEV);
    li.append(a); return li;
  }
  return {
    render: paintSaved, draw: drawNear, drawStar, toggleSaved, locate, again: queue.again,
    // Location is asked for the first time Nearby opens; after that the list keeps its place until the arrow is tapped.
    open() { if (locState === "idle") locate(); else drawNear(); },
    poll() { if (app.route.view === "near" && !hidden()) queue.start(); else queue.stop(); },
  };
}
