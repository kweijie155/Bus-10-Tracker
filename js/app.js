// Start here. Makes the parts, connects them, and decides what each screen shows. The parts never import each other's state: what they
// share is `app` below, and the clock, storage and network are handed to them.
import { HOME } from "./config.js";
import { $ } from "./dom.js";
import { createAsk, createPoller } from "./feed.js";
import { createData } from "./data.js";
import { createRoutes } from "./routes.js";
import { createTimetable } from "./timetable.js";
import { createStore } from "./storage.js";
import { createMap } from "./map.js";
import { createRing } from "./ring.js";
import { createStopView } from "./stop-view.js";
import { createNearView } from "./near-view.js";
import { createRouteView } from "./route-view.js";
import { createStatus } from "./status.js";
import { createNavigation } from "./navigation.js";
import { watchScreen } from "./screen.js";

const time = { now: () => Date.now() }, hidden = () => document.hidden;
const store = createStore(() => localStorage, time);
// route: which screen is open. ctx: the stop and bus the ring view is about; ride: its chosen direction; pin: a direction chosen for an
// address that doesn't name one. The feed is fetched for one stop at a time, feedCode; its data is dropped when the stop changes, so
// nothing passes for another stop's live times.
const app = {
  route: { view: "home" }, ctx: HOME, ride: { v: null, now: null, choices: [], waiting: false }, pin: null, ringBack: "", lastNear: "#near",
  feedCode: null, services: [], buses: [], fetchedAt: 0, failing: false, jumpAt: 0,
  here: null, saved: store.readSaved(),
};
const ask = createAsk((...a) => fetch(...a));
const data = createData(f => fetch(f).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }));
const routes = createRoutes(data), { timetable } = createTimetable(data, routes);
const map = createMap({ app, data, routes, time });
const ring = createRing({ app, routes, timetable }), stopView = createStopView({ app, data, routes, timetable }), status = createStatus({ app });
const near = createNearView({ app, data, routes, store, ask, time, hidden }), routeView = createRouteView({ app, data, routes, scroller: $("scroller") });

function choose() {
  const { ride, pin } = routes.chooseRide({ ctx: app.ctx, pin: app.pin, services: app.services, asked: !!app.fetchedAt || app.failing });
  app.ride = ride; app.pin = pin; app.buses = ride.v ? ride.v.buses : [];
}
const isRing = () => app.route.view === "home" || app.route.view === "bus";
function render() {
  const now = time.now(), { view } = app.route;
  if (isRing()) { ring.render(now); map.draw(); }
  else if (view === "stop") stopView.render(now);
  else if (view === "near") near.render(now);
  status.render(now);
}

// The refresh icon spins only when you ask for a refresh, not on every automatic one, and for at least 0.6 s so a tap visibly does something.
let asked = false, askedAt = 0;
const spin = on => { $("refresh").classList.toggle("spin", on); ["status", "sStatus"].forEach(id => $(id).classList.toggle("busy", on)); };
function refreshNow() { asked = true; askedAt = time.now(); spin(true); poller.poll(); }
function settled() { if (asked) { asked = false; setTimeout(() => { if (!asked) spin(false); }, Math.max(0, 600 - (time.now() - askedAt))); } }

const loadData = () => data.loadAll(() => { choose(); ring.header(); render(); });
const poller = createPoller({ app, ask, store, time, hidden, choose, settled, answered() { loadData(); ring.header(); render(); } });

// Shows the screen for app.route. before: the address of the screen before it.
function enter(before) {
  const { route } = app, isHome = route.view === "home";
  $("viewHome").hidden = !isRing(); $("viewNear").hidden = route.view !== "near"; $("viewStop").hidden = route.view !== "stop"; $("viewRoute").hidden = route.view !== "route";
  // A bus opened from its route goes back to the route; otherwise back to its stop.
  if (route.view === "bus") app.ringBack = before && before.startsWith("#bus/") ? before : "#stop/" + route.code;
  if (!isHome) app.lastNear = location.hash || "#near";
  [[$("tabHome"), isHome], [$("tabNear"), !isHome]].forEach(([t, on]) => on ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current"));

  if (!isHome && !data.stops) data.loadStops().then(() => {
    if (app.route.view === "bus") { app.ctx = { ...app.ctx, stop: routes.stopOf(app.route.code) }; choose(); }
    map.placeStop(); map.fit(); ring.header(); render();
    if (app.route.view === "near") near.draw();
  }, () => {});
  const code = isHome ? HOME.stop.code : route.view === "near" || route.view === "route" ? null : route.code;
  if (code !== app.feedCode) { Object.assign(app, { feedCode: code, services: [], buses: [], fetchedAt: 0, failing: false }); stopView.clear(); }
  if (isRing()) {
    const next = isHome ? HOME : { stop: routes.stopOf(route.code), bus: route.bus, want: route.want }, { ctx } = app;
    if (next.stop.code !== ctx.stop.code || next.bus !== ctx.bus || !next.home !== !ctx.home || JSON.stringify(next.want) !== JSON.stringify(ctx.want)) { app.ctx = next; app.pin = null; map.reset(); choose(); map.placeStop(); }
    map.show();
    ring.header();
  }
  if (route.view === "near") near.open();
  near.poll();
  near.drawStar();
  render();
}
// back: the screen returns to where it was scrolled before.
function entered(back) { if (app.route.view === "route") routeView.open(!back); poller.poll(); }
const nav = createNavigation({ app, enter, entered });

for (const id of ["refresh", "status", "sStatus"]) $(id).addEventListener("click", refreshNow);
$("recenter").addEventListener("click", map.fit);
$("locate").addEventListener("click", near.locate);
$("q").addEventListener("input", near.draw);
$("star").addEventListener("click", () => { near.toggleSaved(); const b = $("star"); b.classList.remove("pop"); void b.offsetWidth; if (b.getAttribute("aria-pressed") === "true") b.classList.add("pop"); });
document.addEventListener("visibilitychange", () => { near.poll(); if (hidden()) poller.pause(); else poller.poll(); });
addEventListener("online", () => { data.again(); if (app.fetchedAt) loadData(); poller.poll(); near.again(); map.retry(); });
addEventListener("pageshow", e => { if (e.persisted) { poller.poll(); near.poll(); } });

addEventListener("touchstart", () => {}, { passive: true });   // iPhone Safari only shows a button as pressed when the page listens for touches
store.forgetOld();
watchScreen();
setInterval(render, 1000);
nav.start();
map.load();
// Offline: sw.js keeps a copy of the app and its data files, so it opens without a connection (see sw.js).
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
