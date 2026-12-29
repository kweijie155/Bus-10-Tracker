// The map: Leaflet, the numbered buses, the road they take, and where the map is looking. Leaflet loads after the bus times, and a map
// that can't load never touches them.
import { HOME, SG, LEAFLET } from "./config.js";
import { $, setText } from "./dom.js";
import { km, hasPos, decode, nearestSeg, passOf } from "./geo.js";
import { ago, away } from "./format.js";
import { alive, feedState, departed } from "./feed.js";
import { wayId } from "./routes.js";
import { play, still } from "./motion.js";

export function createMap({ app, data, routes, time }) {
  const { svcKey, stopsAway } = routes;
  // pins: one per bus, by rank (null where a bus has no position). They are kept and moved, so a bus glides along instead of jumping.
  let map = null, stopPin = null, pins = [], pinTimes = [], fitted = false, drawn = false;
  // Redraws the buses only when something about them changed: a new answer, a bus that has gone, or times that got old. It runs every
  // second with the rest of the ring view and never moves the map, so your own pan and zoom stay.
  let mapState = "loading", tilesBad = false, mapKey = "";
  // The road from the farthest bus shown to the stop, from the route's shape (routes.json, an encoded polyline per direction).
  let line = null;
  const shapes = {};
  function drawMap() {
    if ($("viewHome").hidden) return;
    const now = time.now(), list = alive(app.buses, now), state = feedState(app, now), old = state !== "fresh", placed = list.slice(0, 3).filter(hasPos);
    setText($("mapnote"), [
      placed.length && old && map ? "Last known positions, " + ago(now - app.fetchedAt) : "",
      list[0] && !hasPos(list[0]) ? "Bus 1 has no position yet, so it may not have left the interchange" : "",
      mapState === "failed" ? "Map unavailable right now. The bus times above still work." : tilesBad ? "The map pictures can't load right now, so only the pins show." : "",
    ].filter(Boolean).join(". "));
    if (!map) return;
    const key = JSON.stringify([app.ctx.stop.code, app.ctx.bus, app.ride.now && wayId(app.ride.now), old, !!data.svc, !!data.shapes, !!data.stops, list.map(b => [b.lat, b.lng])]);
    if (key === mapKey) return;
    mapKey = key;
    // Buses that have left take their pins with them; the next bus keeps its own pin and only gets the new number.
    for (let gone = departed(pinTimes, list, now); gone > 0; gone--) dropPin(pins.shift());
    pinTimes = list.map(b => b.at);
    while (pins.length > list.length) dropPin(pins.pop());
    list.forEach((b, i) => { pins[i] = movePin(pins[i], b, i, old); });
    if (data.svc && data.shapes) drawLine(list, old); else if (data.svc && placed.length) data.loadShapes().then(() => drawMap(), () => {});
    // The same in words, for VoiceOver.
    setText($("mapSr"), (old && placed.length ? "Last known positions. " : "") + (list.slice(0, 3).map((b, i) => {
      const n = stopsAway(b, app.ctx.bus, app.ctx.stop.code, app.ride.now && app.ride.now.call);
      return "Bus " + (i + 1) + (!hasPos(b) ? " has no position yet." : " is " + (n ? away(n) + (hasPos(app.ctx.stop) ? ", " : "") : "") + (hasPos(app.ctx.stop) ? km(app.ctx.stop, b).toFixed(1) + " km from the stop" : n ? "" : "on the map") + ".");
    }).join(" ") || "No buses to show on the map."));
    if (!fitted && placed.length) { fit(); fitted = true; }
  }
  const pinIcon = (i, old, ping) => L.divIcon({ className: "", html: '<div class="pin b' + (i + 1) + (old ? " old" : ping ? " ping" : "") + '">' + (i + 1) + "</div>", iconSize: [30, 30], iconAnchor: [15, 15] });
  const dropPin = p => { if (p) p.remove(); };
  function movePin(pin, b, i, old) {
    if (!hasPos(b)) { dropPin(pin); return null; }
    if (!pin) {
      pin = L.marker([b.lat, b.lng], { keyboard: false, zIndexOffset: 100 - i, icon: pinIcon(i, old, true) }).addTo(map);
      pin.look = i + "/" + old;
      play(pin.getElement().firstElementChild, [{ opacity: 0, transform: "scale(.5)" }, { transform: "scale(1.12)", offset: .6 }, {}], { duration: 420, delay: i * 70 });
      return pin;
    }
    const at = pin.getLatLng(), moved = at.lat !== b.lat || at.lng !== b.lng, e = pin.getElement();
    if (moved || pin.look !== i + "/" + old) pin.setIcon(pinIcon(i, old, moved)).setZIndexOffset(100 - i);
    pin.look = i + "/" + old;
    if (moved) {
      // A bus moves a street or two between answers: it glides there. Leaflet moves pins itself while zooming, so the glide steps aside.
      if (!still()) { e.classList.add("glide"); setTimeout(() => e.classList.remove("glide"), 1300); }
      pin.setLatLng([b.lat, b.lng]);
    }
    return pin;
  }
  function drawLine(list, old) {
    if (line) { line.remove(); line = null; }
    const key = svcKey(app.ctx.bus), st = app.ctx.stop, far = list.slice(0, 3).filter(hasPos).pop(), call = app.ride.now && app.ride.now.call;
    if (!map || !far || !key || !call || !data.shapes[key] || !data.shapes[key][call.d] || !hasPos(st)) return;
    const pts = shapes[key + "/" + call.d] ||= decode(data.shapes[key][call.d]);
    if (pts.length < 2) return;
    const iS = passOf(pts, st, call, data.svc[key].routes[call.d].filter(c => c === st.code).length);
    if (iS < 0) return;
    const [iB, off] = nearestSeg(pts, far, iS + 1);
    if (off > 500) return;   // the bus isn't on this route's road (a detour, or a bad GPS fix)
    line = L.polyline([[far.lat, far.lng], ...pts.slice(iB + 1, iS + 1), [st.lat, st.lng]], { color: old ? "#959cad" : "#8ea6ff", weight: 4, opacity: .65, lineCap: "round", lineJoin: "round", interactive: false }).addTo(map);
    // The first time, the road draws itself from the bus to the stop.
    if (!drawn) { drawn = true; const path = line.getElement(), len = path && path.getTotalLength(); if (len) play(path, [{ strokeDasharray: len, strokeDashoffset: len }, { strokeDasharray: len, strokeDashoffset: 0 }], { duration: 1100, delay: 150 }); }
  }
  function fit() {
    if (!map) return;
    const first = alive(app.buses, time.now()).find(hasPos), st = app.ctx.stop;
    if (!hasPos(st)) return;
    if (first) map.fitBounds([[st.lat, st.lng], [first.lat, first.lng]], { padding: [48, 48], maxZoom: 16 });
    else map.setView([st.lat, st.lng], 16);
  }
  // Moves the map to the ring view's stop.
  function placeStop() {
    if (!map) return;
    mapKey = "";
    pins.forEach(dropPin); pins = []; pinTimes = []; drawn = false;
    if (line) { line.remove(); line = null; }
    const st = app.ctx.stop;
    if (hasPos(st)) stopPin.setLatLng([st.lat, st.lng]);
    stopPin.setIcon(L.divIcon({ className: "", html: '<div class="pin stop">' + (app.ctx.home ? "Your stop" : "This stop") + "</div>", iconSize: [90, 34], iconAnchor: [45, 34] }));
  }
  // The map loads after the bus times, so a slow map server never holds them back. It shows once both Leaflet files are in.
  function initMap() {
    if (!window.L || map) return;
    $("mapbox").hidden = false;
    map = L.map("map", { zoomControl: false, attributionControl: true, minZoom: 11, maxZoom: 19, maxBounds: SG, maxBoundsViscosity: 1 }).setView([HOME.stop.lat, HOME.stop.lng], 16);
    // OneMap (Singapore Land Authority) needs no key. CARTO's free tiles now answer "API key required", which left the map blank.
    const tiles = L.tileLayer("https://www.onemap.gov.sg/maps/tiles/Night/{z}/{x}/{y}.png", { minZoom: 11, maxZoom: 19, bounds: SG, attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" alt="" style="height:14px;width:14px;vertical-align:-2px">&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>' });
    let missed = 0;
    tiles.on("tileerror", () => { if (++missed >= 3) { tilesBad = true; drawMap(); } }).on("tileload", () => { missed = 0; if (tilesBad) { tilesBad = false; drawMap(); } });
    tiles.addTo(map);
    map.attributionControl.setPrefix(false);
    map.on("zoomstart", () => pins.forEach(p => p && p.getElement().classList.remove("glide")));
    play($("mapbox"), [{ opacity: 0 }, {}], { duration: 500, easing: "ease" });
    stopPin = L.marker([HOME.stop.lat, HOME.stop.lng], { keyboard: false, zIndexOffset: 200, icon: L.divIcon({ className: "", html: '<div class="pin stop">Your stop</div>', iconSize: [90, 34], iconAnchor: [45, 34] }) }).addTo(map);
    mapState = "ready";
    placeStop(); fit();
    drawMap();
  }
  // If Leaflet can't load, the note under the map's place says so and the bus times carry on. It is tried again when the connection is back.
  function loadMap() {
    if (map) return;
    mapState = "loading";
    document.querySelectorAll(".leaflet-file").forEach(x => x.remove());
    const css = document.createElement("link"), js = document.createElement("script");
    let ready = 0;
    const done = () => { if (++ready === 2) initMap(); };
    const bad = () => { mapState = "failed"; drawMap(); };
    css.className = js.className = "leaflet-file"; css.crossOrigin = js.crossOrigin = "anonymous";   // without this the offline copy can't be checked or saved
    css.onerror = js.onerror = bad;
    css.rel = "stylesheet"; css.href = LEAFLET + "css"; css.onload = done;
    js.src = LEAFLET + "js"; js.async = true; js.onload = done;
    document.head.append(css, js);
  }
  return {
    draw: drawMap, fit, placeStop, load: loadMap,
    retry() { if (mapState === "failed") loadMap(); },
    reset() { fitted = false; },                                       // a new stop or bus: look at it once its buses are in
    show() { if (map) { map.invalidateSize(); if (!fitted) fit(); } },   // the ring view is back on screen
  };
}
