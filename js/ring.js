// The ring view: header, direction switch, countdown ring, approach line, the two cards and the first and last bus.
import { DUE, RING } from "./config.js";
import { $, el, setText, loadEl, fill, slideSwitch, TYPE } from "./dom.js";
import { km, hasPos } from "./geo.js";
import { clock, countdown, spoken, away } from "./format.js";
import { alive, feedState, departed } from "./feed.js";
import { wayId, rideLink } from "./routes.js";
import { fmtMin, nextText, basis } from "./timetable.js";
import { play, appear, slideIn, fillPips, roll, still } from "./motion.js";

export function createRing({ app, routes, timetable }) {
  const { wayText, stopsAway } = routes;
  function chips(b) {
    if (!b) return [];
    return [loadEl(b, "chip"), TYPE[b.type] && el("span", "chip", TYPE[b.type]), el("span", "chip track" + (b.gps ? " live" : ""), b.gps ? "Live GPS" : "Scheduled")].filter(Boolean);
  }
  // "Double deck · Live GPS" (or "· 7 stops away" once its place on the route is known): if the card is too narrow it breaks between the two, never inside one.
  function deckAndGps(b) { const n = stopsAway(b, app.ctx.bus, app.ctx.stop.code, app.ride.v && app.ride.v.call), s = el("span", "x"), parts = [TYPE[b.type], n ? away(n) : b.gps ? "Live GPS" : "Scheduled"].filter(Boolean); parts.forEach((t, i) => { if (i) s.append(" · "); s.append(el("span", "", t)); }); return s; }
  // A card's lines: arrival time, how full it is, then deck and tracking together.
  function details(b) {
    if (!b) return [el("span", "", app.failing ? "Waiting for the feed" : "No time yet")];
    return [el("span", "", clock(b.at)), loadEl(b, "load"), deckAndGps(b)].filter(Boolean);
  }
  // The ring closes as bus 1 comes within 30 minutes: bright at the bus, dimmer behind it, with a tick for every minute. --p is how far it
  // has closed (0 to 1); the arc, the dot and the glow all follow it (app.css). It moves in steps of half a degree, so the phone only
  // redraws the ring when there is something to see. The small rings on cards 2 and 3 do the same for their buses.
  const closed01 = (b, now) => !b ? 0 : b.at - now <= DUE ? 1 : Math.min(1, Math.max(0, 1 - (b.at - now) / (RING * 60000)));
  const setP = (e, p) => { const v = String(Math.round(p * 720) / 720); if (e.dataset.p !== v) { e.dataset.p = v; e.style.setProperty("--p", v); } };
  let wasNow = false;
  function drawRing(b1, now) {
    const ring = $("ring"), p = closed01(b1, now), isNow = !!b1 && b1.at - now <= DUE;
    setP(ring, p);
    ring.classList.toggle("empty", !b1);
    ring.classList.toggle("far", !!b1 && p === 0);                      // over 30 min away: no dot at 12 o'clock, where "Now" would be
    ring.classList.toggle("now", isNow);
    if (isNow && !wasNow) play(ring, [{}, { transform: "scale(1.035)", offset: .4 }, {}], { duration: 600 });
    wasNow = isNow;
  }
  // The approach line: buses 1 to 3 as dots sliding towards "Now" over a span of 30 to 90 minutes. Dots never overlap. Each dot sits in a
  // lane as wide as the line, and the lane is what moves, so the phone's graphics chip can do it.
  const at = x => "translateX(" + x + "%)";
  const marks = [1, 2, 3].map(n => { const lane = el("span", "lane"), m = el("span", "mark num b" + n, String(n)); m.hidden = true; lane.append(m); $("rail").append(lane); return { lane, m, x: 100 }; });
  function drawMarks(list, now, span, gone) {
    const gap = 30 / Math.max(60, $("rail").clientWidth || 300);
    const pos = list.slice(0, 3).map(b => Math.min(1, Math.max(0, (b.at - now) / 60000 / span)));
    for (let i = 1; i < pos.length; i++) pos[i] = Math.max(pos[i], pos[i - 1] + gap);
    for (let i = pos.length - 1; i >= 0; i--) pos[i] = Math.max(0, Math.min(pos[i], i === pos.length - 1 ? 1 : pos[i + 1] - gap));
    const was = marks.map(k => k.m.hidden ? null : k.x);
    // A bus that has left rolls off the "Now" end; the others keep their place on the line and take its number and colour.
    if (gone && was[0] != null && !still()) { const g = marks[0].lane.cloneNode(true); $("rail").append(g); play(g, [{}, { transform: at(was[0] - 6), opacity: 0 }], { duration: 450, fill: "both" }).onfinish = () => g.remove(); }
    marks.forEach(({ lane, m }, i) => {
      m.hidden = i >= pos.length;
      if (m.hidden) return;
      const x = Math.round(pos[i] * 400) / 4, from = was[i + gone];
      if (x !== marks[i].x || was[i] == null) { marks[i].x = x; lane.style.transform = at(x); }
      if (gone) { play(lane, [{ transform: at(from ?? 106), opacity: from == null ? 0 : 1 }, {}], { duration: 900 }); if (from != null) play(m, [{ backgroundColor: "var(--c" + (i + 1 + gone) + ")" }, {}], { duration: 700, easing: "ease" }); }
      else if (was[i] == null) play(lane, [{ transform: at(106), opacity: 0 }, { opacity: 1, offset: .4 }, {}], { duration: 1000, delay: i * 70 });
    });
    $("wayLeft").style.transform = "scaleX(" + (pos.length ? marks[0].x / 100 : 0) + ")";
  }
  // New chips and lines fade in; the crowding bars fill up. What hasn't changed stays as it is.
  function show(box, kids, delay = 0) { const fresh = fill(box, kids); if (fresh) fresh.forEach((k, i) => { appear(k, delay + i * 50); fillPips(k, delay + 120); }); }
  const parts = [".hero", ".cards", ".approach"].map(s => document.querySelector(s));
  // The ring view's header: bus 10 at home, or the picked bus and stop with a way back.
  function header() {
    const st = app.ctx.stop, way = app.ride.now ? wayText(app.ctx.bus, st.code, app.ride.now) : "";
    setText($("plate"), app.ctx.bus); $("plate").setAttribute("aria-label", "Bus " + app.ctx.bus);
    setText($("tName"), st.name);
    setText($("tSub"), app.ctx.home ? "To Kent Ridge · stop " + st.code : (way ? way + " · " : "") + "stop " + st.code);
    $("back").hidden = !!app.ctx.home; $("back").href = app.ringBack || "#stop/" + st.code;
    $("back").setAttribute("aria-label", (app.ringBack || "").startsWith("#bus/") ? "Back to the route" : "Back to the stop");
    // The direction switch, only when there is a choice. Buttons are kept while the choices stay the same, so focus is never lost.
    const box = $("dirs"), list = app.ctx.home || app.ride.choices.length < 2 ? [] : app.ride.choices, key = list.map(c => wayId(c) + wayText(app.ctx.bus, st.code, c)).join("|");
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      const at = box.contains(document.activeElement) ? document.activeElement.dataset.way : null;
      box.replaceChildren(...list.map(c => { const b = el("button", "", wayText(app.ctx.bus, st.code, c) || "Direction not given"); b.type = "button"; b.dataset.way = wayId(c); b.addEventListener("click", () => location.replace(rideLink(app.ctx.stop.code, app.ctx.bus, c, true))); return b; }));
      if (at) { const b = [...box.children].find(x => x.dataset.way === at); if (b) b.focus({ preventScroll: true }); }
    }
    box.hidden = !list.length;
    const on = app.ride.now && list.find(c => wayId(c) === wayId(app.ride.now));
    [...box.children].forEach((b, i) => b.setAttribute("aria-pressed", String(list[i] === on)));
    slideSwitch(box);
  }
  // Which times were on screen last, to see a bus leave and the next one take its place.
  let before = { key: "", at: [] };
  function renderRing(now) {
    const list = alive(app.buses, now), [b1, b2, b3] = list;
    const key = [app.ctx.stop.code, app.ctx.bus, app.ride.now && wayId(app.ride.now)].join("/"), gone = before.key === key ? departed(before.at, list, now) : 0;
    before = { key, at: list.map(b => b.at) };
    const long = b => !!b && b.at - now >= 3600000;
    const state = feedState(app, now), call = app.ride.now ? app.ride.now.call : null;
    // Times from an old reply, or from before the feed dropped, are greyed so they never pass for live.
    const old = !!b1 && state !== "fresh";
    parts.forEach(p => p.classList.toggle("old", old));
    const tt = timetable(app.ctx.stop.code, app.ctx.bus, call, now), closed = !b1 && !!tt && !tt.running;
    const none = !b1 && state === "fresh" && !app.ride.waiting;
    $("viewHome").classList.toggle("nobus", !b1 && (!!app.fetchedAt || app.failing || closed));   // no bus: the ring says so once, no empty cards or line
    if (b1) {
      const lbl = b1.at - now <= DUE ? "Next bus" : "Next bus in";
      $("heroLbl").textContent = old ? "Last known: " + lbl.toLowerCase() : lbl;
      roll($("heroTime"), countdown(b1, now));
      const n = stopsAway(b1, app.ctx.bus, app.ctx.stop.code, call), far = n ? " · " + away(n) : hasPos(b1) && hasPos(app.ctx.stop) ? " · " + km(app.ctx.stop, b1).toFixed(1) + " km from the stop" : "";
      $("heroSub").textContent = "Arrives about " + clock(b1.at) + far;
    } else if (closed) {
      // The timetable says this bus isn't running at this hour, and the feed has no times for it.
      $("heroLbl").textContent = "Bus " + app.ctx.bus;
      setText($("heroTime"), "Not running");
      $("heroSub").textContent = tt.next ? "First bus " + nextText(tt) : "No bus " + app.ctx.bus + " here this week";
    } else {
      // "None" only when a fresh answer has no times for this bus this way; if the feed can't be reached, say so.
      const way = app.ride.choices.length > 1 && app.ride.now ? wayText(app.ctx.bus, app.ctx.stop.code, app.ride.now).replace(/^To /, "to ") : "";
      $("heroLbl").textContent = "Next bus";
      setText($("heroTime"), app.failing ? "Offline" : none ? "None" : "-");
      $("heroSub").textContent = app.failing ? "Retrying every 8 s. Tap refresh to try now." : none ? "No bus " + app.ctx.bus + (way.startsWith("to ") ? " " + way : "") + " times right now" : "Getting live times";
    }
    const off = !b1 && app.failing;
    setText($("heroSr"), b1 ? (old ? "Last known: " : "") + "Bus " + app.ctx.bus + " " + spoken(b1, now) + ", at about " + clock(b1.at) + ($("heroSub").textContent.includes("stop") ? ", " + $("heroSub").textContent.split(" · ")[1] : "") : $("heroLbl").textContent + ": " + $("heroTime").textContent + ". " + $("heroSub").textContent);
    $("heroTime").className = "big num" + (long(b1) || (!b1 && (app.failing || none || closed)) ? " long" : "") + (off ? " off" : "") + (!b1 && !app.failing && !none && !closed ? " wait" : "") + (app.jumpAt && now - app.jumpAt < 900 ? " jump" : "");
    const lastBus = tt && tt.lastAt != null && b1 ? [el("span", "chip lastbus", "Last bus " + fmtMin(tt.lastAt))] : [];
    show($("heroChips"), [...chips(b1), ...lastBus], 60);
    // Today's first and last bus at this stop, amber in the last half hour.
    $("hours").hidden = !tt;
    if (tt) {
      setText($("hoursT"), tt.lastAt != null ? "Last bus at " + fmtMin(tt.lastAt) : !tt.today ? "No bus " + app.ctx.bus + " here today" : !tt.sure ? "Depends on the direction: first bus from " + fmtMin(tt.today[0]) + ", last bus by " + fmtMin(tt.today[1]) : "Today: first bus " + fmtMin(tt.today[0]) + ", last bus " + fmtMin(tt.today[1]));
      setText($("hoursQ"), basis(tt));
      $("hours").classList.toggle("soon", tt.lastAt != null);
    }
    drawRing(b1, now);
    $("t2").textContent = countdown(b2, now); $("t2").classList.toggle("long", long(b2)); $("t2").classList.toggle("none", !b2); show($("m2"), details(b2), 60);
    $("t3").textContent = countdown(b3, now); $("t3").classList.toggle("long", long(b3)); $("t3").classList.toggle("none", !b3); show($("m3"), details(b3), 110);
    const last = list.length ? (list[list.length - 1].at - now) / 60000 : 0, span = [30, 45, 60, 90].find(s => s >= last + 3) || 90;
    [...$("ticks").children].forEach((t, i) => { t.textContent = i === 0 ? "Now" : Math.round(span * i / 3) + (i === 3 ? " min" : ""); });
    drawMarks(list, now, span, gone);
    setP($("sw2"), closed01(b2, now)); setP($("sw3"), closed01(b3, now));
    if (gone) { slideIn($("t2"), 36, 40); slideIn($("t3"), 36, 90); }
    // Nothing to show yet: a light runs round the ring and the cards show where the times will be.
    const seeking = !b1 && !closed && !app.fetchedAt && !app.failing;
    $("ring").classList.toggle("seek", seeking); $("viewHome").classList.toggle("loading", seeking);
    // The countdown in the header, for when the ring is scrolled away. VoiceOver has it already.
    const t = $("heroTime").textContent;
    setText($("tMini"), b1 || closed ? $("heroLbl").textContent + " " + (/^\d/.test(t) ? t : t.toLowerCase()) : "");
    $("tMini").classList.toggle("old", old);
  }
  new IntersectionObserver(([e]) => $("viewHome").classList.toggle("past", !e.isIntersecting && e.boundingClientRect.height > 0 && !!$("tMini").textContent), { root: $("scroller"), rootMargin: "-66px 0px 0px" }).observe($("heroTime"));
  return { header, render: renderRing };
}
