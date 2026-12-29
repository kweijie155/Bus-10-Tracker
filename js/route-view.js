// One bus's route, stop by stop, with a switch for the other direction.
import { HOME } from "./config.js";
import { $, el, setText, slideSwitch, CHEV } from "./dom.js";
import { km } from "./geo.js";
import { dist } from "./format.js";
import { rideLink } from "./routes.js";
import { play, rise } from "./motion.js";

export function createRouteView({ app, data, routes, scroller: sc }) {
  const { svcKey, placeName, boardable } = routes;
  // A bus's route: its stops in order for one direction, with a switch for the other. The stop closest to you is marked and
  // scrolled into view. Tap a stop for that bus's ring view there.
  const dirOf = {};
  let routeScroll = false, shown = "", turned = 0;   // shown: the route and direction on screen; turned: which way the switch just went
  function renderRoute() {
    const no = app.route.bus, key = svcKey(no);
    setText($("rPlate"), key || no); $("rPlate").setAttribute("aria-label", "Bus " + (key || no));
    const empty = note => { setText($("rName"), "Bus " + no); setText($("rSub"), ""); setText($("rNote"), note); $("rList").replaceChildren(); $("rDirs").hidden = true; };
    if (!data.svc || !data.stops) {
      empty("Loading the route");
      Promise.all([data.loadServices(), data.loadStops()]).then(() => { if (app.route.view === "route") renderRoute(); }, () => { if (app.route.view === "route") setText($("rNote"), "Couldn't load the route. Check your connection and try again."); });
      return;
    }
    if (!key) return empty("There's no bus " + no + " in the route list.");
    const sv = data.svc[key], name = c => placeName(c) || "Stop " + c;
    if (dirOf[key] == null) dirOf[key] = app.here ? sv.routes.map((r, i) => [i, Math.min(...r.map(c => data.stops.byCode[c] ? km(app.here, data.stops.byCode[c]) : 1e9))]).sort((a, b) => a[1] - b[1])[0][0] : 0;
    const d = Math.min(dirOf[key], sv.routes.length - 1), r = sv.routes[d], loop = r[0] === r[r.length - 1];
    setText($("rName"), loop ? name(r[0]) + " loop" : "To " + name(r[r.length - 1]));
    setText($("rSub"), r.length + " stops · from " + name(r[0]));
    $("rDirs").hidden = sv.routes.length < 2;
    [...$("rDirs").children].forEach((b, i) => { const rr = sv.routes[i]; b.hidden = !rr; if (rr) { setText(b, "To " + name(rr[rr.length - 1])); b.setAttribute("aria-pressed", String(i === d)); } });
    slideSwitch($("rDirs"));
    let near = -1, nd = Infinity;
    if (app.here) r.forEach((c, i) => { const p = data.stops.byCode[c]; if (p) { const m = km(app.here, p) * 1000; if (m < nd) { nd = m; near = i; } } });
    $("rList").replaceChildren(...r.map((c, i) => {
      const st = data.stops.byCode[c] || { code: c, name: "Stop " + c, road: "" }, li = el("li"), a = el("a", "stop" + (i === 0 || i === r.length - 1 ? " end" : "") + (i === near ? " me" : "")), rt = el("span", "rt"), sub = el("span", "num", (st.road ? st.road + " · " : "") + c), pt = el("span", "pt");
      const calls = boardable(key, c);
      a.href = rideLink(c, key, { dest: r[r.length - 1], visit: r.slice(0, i + 1).filter(x => x === c).length }, calls.length > 1 && i < r.length - 1);
      if (c === HOME.stop.code) sub.prepend(el("span", "tag", "Your stop"));
      if (i === near) sub.prepend(el("span", "tag near", "Closest, " + dist(nd)));
      pt.append(el("i")); rt.append(el("b", "", st.name), sub);
      a.append(pt, rt); a.insertAdjacentHTML("beforeend", CHEV);
      li.append(a); return li;
    }));
    setText($("rNote"), "");
    if (routeScroll && near > 2) { const row = $("rList").children[near]; sc.scrollTop += row.getBoundingClientRect().top - sc.getBoundingClientRect().top - 180; }
    routeScroll = false;
    // The line draws itself down the stops. After a switch of direction the new stops come in from that side.
    if (shown !== key + "/" + d) {
      play($("rList"), [{ transform: "scaleY(0)" }, {}], { duration: 900, pseudoElement: "::before" });
      if (turned) play($("rList"), [{ opacity: 0, transform: `translateX(${turned * 28}px)` }, {}], { duration: 380 });
      else rise([...$("rList").children].slice(Math.max(0, near - 3), Math.max(0, near - 3) + 10));
      shown = key + "/" + d;
    }
    turned = 0;
  }
  [...$("rDirs").children].forEach((b, i) => b.addEventListener("click", () => { const key = svcKey(app.route.bus); if (key) { turned = Math.sign(i - (dirOf[key] || 0)); dirOf[key] = i; sc.scrollTop = 0; routeScroll = true; renderRoute(); } }));
  return { open(toClosest) { routeScroll = toClosest; renderRoute(); } };
}
