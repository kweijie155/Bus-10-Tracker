// The stop page: every bus at one stop, a row per direction, updated in place.
import { $, el, setText, swap, pips, LOAD, CHEV } from "./dom.js";
import { byNo, mins } from "./format.js";
import { RING } from "./config.js";
import { alive, feedState } from "./feed.js";
import { sameCall, wayId, rideLink } from "./routes.js";
import { nextText, basis } from "./timetable.js";
import { play, rise, settle, roll, fillPips } from "./motion.js";

export function createStopView({ app, data, routes, timetable }) {
  const { stopOf, svcKey, callsOf, boardable, endOf, variantsAt, wayText, destOf } = routes;
  // Every bus at the chosen stop, by service number. Rows are updated in place, never rebuilt, so a tap is never lost mid-refresh.
  const rows = new Map();
  const LOADWORD = { SEA: "seats free", SDA: "standing room", LSD: "crowded" };
  function stopRow(no) {
    const li = el("li"), a = el("a", "row"), badge = el("span", "badge num", no), rt = el("span", "rt"), dest = el("b"), later = el("span", "later num");
    const rd = el("span", "rd"), next = el("span", "next num"), n = el("span"), unit = el("small", "", "min"), load = el("span", "pips");
    load.setAttribute("aria-hidden", "true"); next.append(n, unit); rd.append(next, load); rt.append(dest, later);
    a.append(badge, rt, rd); a.insertAdjacentHTML("beforeend", '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>');
    const near = el("i", "nearness"); a.append(near);
    li.append(a);
    return { li, a, dest, later, n, unit, load, near, next, loadKey: null };
  }
  function renderStop(now) {
    const st = stopOf(app.route.code);
    setText($("sName"), st.name); setText($("sSub"), (st.road ? st.road + " · " : "") + "stop " + st.code);
    const state = feedState(app, now), list = variantsAt(app.services, st.code).map(v => ({ ...v, b: alive(v.buses, now) })).sort((a, b) => byNo(a.no, b.no) || (wayId(a) < wayId(b) ? -1 : 1));
    const ul = $("svcList"), ids = new Set(list.map(s => s.id));
    // The first rows to arrive come in as a wave. Later, when a bus appears or goes, the rows around it slide to their new places.
    const first = !rows.size, changed = !first && (list.length !== rows.size || list.some(s => !rows.has(s.id))), settled = changed ? settle([...rows.values()].map(r => r.li)) : null, added = [];
    // Rows that are gone leave first, so the others never have to move (moving a row would drop the focus on it).
    let lost = false;
    rows.forEach((r, id) => { if (!ids.has(id)) { lost ||= r.li.contains(document.activeElement); r.li.remove(); rows.delete(id); } });
    if (lost) $("sName").focus({ preventScroll: true });
    list.forEach((s, i) => {
      let r = rows.get(s.id);
      if (!r) { r = stopRow(s.no); rows.set(s.id, r); added.push(r); }
      if (ul.children[i] !== r.li) ul.insertBefore(r.li, ul.children[i] || null);
      const [b1, b2, b3] = s.b, dest = wayText(s.no, st.code, s), t = mins(b1, now), more = [b2, b3].filter(Boolean).map(b => mins(b, now));
      r.a.href = rideLink(st.code, s.no, s, list.filter(x => x.no === s.no).length > 1 || boardable(svcKey(s.no), st.code).length > 1);
      r.a.setAttribute("aria-label", ["Bus " + s.no + (dest ? " " + dest.replace(/^To /, "to ") : ""), !b1 ? "no time" : (state === "fresh" ? "" : "last known: ") + (t === "Now" ? "arriving now" : t + " min"),
        b1 && LOADWORD[b1.load], b1 && (b1.gps ? "live GPS" : "scheduled"), more.length && "then " + more.map(m => m === "Now" ? "now" : m + " min").join(" and ")].filter(Boolean).join(", "));
      setText(r.dest, dest || "Bus " + s.no);
      setText(r.later, b2 ? "then " + [b2, b3].filter(Boolean).map(b => mins(b, now)).join(" · ").replace(/^Now/, "now") + (mins(b3 || b2, now) === "Now" ? "" : " min") : b1 ? "No more times yet" : "No time right now");
      roll(r.n, t); r.next.classList.toggle("now", t === "Now"); r.unit.hidden = !/^\d+$/.test(t);
      const lk = b1 && LOAD[b1.load] ? b1.load : "";
      if (r.loadKey !== lk) { r.loadKey = lk; r.load.className = "pips " + lk; r.load.replaceChildren(...(lk ? pips(LOAD[lk][1]).childNodes : [])); fillPips(r.a, first ? 200 + Math.min(i, 5) * 40 : 0); }
      // A thin line under the row, as the ring: it fills as the bus comes within 30 minutes.
      const p = !b1 ? 0 : t === "Now" ? 1 : Math.max(0, Math.round((1 - (b1.at - now) / (RING * 60000)) * 200) / 200);
      if (r.p !== p) { r.p = p; r.near.style.transform = "scaleX(" + p + ")"; }
    });
    if (first) { rise(added.map(r => r.li)); added.forEach((r, i) => play(r.near, [{ transform: "scaleX(0)" }, {}], { duration: 900, delay: 120 + Math.min(i, 5) * 40 })); }
    else if (settled) { settled(); rise(added.map(r => r.li)); }
    $("svcWait").hidden = !!app.fetchedAt || app.failing;
    ul.classList.toggle("old", !!app.fetchedAt && state !== "fresh");
    const others = renderOthers(st, list, now);
    setText($("sNote"), !app.fetchedAt ? (app.failing ? "Can't reach the live feed. Retrying every 8 s." : "") : list.length ? "Tap a bus for its ring view." : state === "failed" ? "Can't reach the live feed. Retrying every 8 s." : state !== "fresh" ? "Getting live times" : others ? "No live times at this stop right now." : "No buses at this stop right now.");
  }
  // Buses that call at this stop but have no live times: not running at this hour (with the next first bus), or no times yet.
  let otherKey = "";
  function renderOthers(st, live, now) {
    const now3 = no => live.filter(v => v.no.toLowerCase() === no.toLowerCase()), list = [];
    let base = "";
    const add = (no, call, many) => {
      const tt = timetable(st.code, no, call, now), key = svcKey(no);
      if (tt && !tt.running) base = basis(tt);
      list.push({ no, href: rideLink(st.code, no, call && { dest: endOf(key, call), visit: call.visit }, many), dest: destOf(no, st.code, call), say: !tt ? "No live times" : tt.running ? "No live times right now" : tt.next ? "Not running · first bus " + nextText(tt) : "Not running" });
    };
    if (app.fetchedAt && data.firstlast && data.firstlast[st.code]) for (const no of [...new Set(data.firstlast[st.code].map(x => x.split(" ")[0]))].sort(byNo)) {
      const got = now3(no), key = svcKey(no), calls = boardable(key, st.code), ends = callsOf(key, st.code);
      if (!calls.length) { if (!got.length) add(no, ends[0] || null, false); continue; }
      if (got.some(v => !v.call)) continue;   // the feed doesn't say which way its times are for, so nothing is claimed about the others
      calls.forEach(c => { if (!got.some(v => sameCall(v.call, c))) add(no, c, calls.length > 1); });
    }
    const key = st.code + list.map(o => o.no + o.say + o.dest).join("|");
    if (key !== otherKey) {
      otherKey = key;
      setText($("otherQ"), base);
      swap($("otherList"), list.map(o => {
        const li = el("li"), a = el("a", "row dim"), rt = el("span", "rt");
        a.href = o.href;
        rt.append(el("b", "", o.dest || "Bus " + o.no), el("span", "", o.say));
        a.append(el("span", "badge num", o.no), rt); a.insertAdjacentHTML("beforeend", CHEV);
        li.append(a); return li;
      }));
    }
    $("otherBox").hidden = !list.length;
    return list.length;
  }
  return { render: renderStop, clear() { rows.forEach(r => r.li.remove()); rows.clear(); } };
}
