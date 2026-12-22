// Which way is a bus going, and where is it on its route? Pure sums over the stop and route lists in `data` (see data.js).
import { HOME } from "./config.js";
import { hasPos, segDist } from "./geo.js";
import { bussesOf } from "./feed.js";

export const sameCall = (a, b) => !!a && !!b && a.d === b.d && a.visit === b.visit;
// A variant in an address: its last stop, plus ".2" for the second call. "-" when the feed gives no direction.
export const wayId = o => (o.dest || "-") + (o.visit > 1 ? "." + o.visit : "");
export const rideLink = (code, no, o, many) => "#stop/" + code + "/" + encodeURIComponent(no) + (many && o ? "/" + wayId(o) : "");

export function createRoutes(data) {
  const stopOf = code => (data.stops && data.stops.byCode[code]) || (code === HOME.stop.code ? HOME.stop : { code, lat: 0, lng: 0, name: "Stop " + code, road: "" });
  const placeName = code => data.stops && data.stops.byCode[code] ? data.stops.byCode[code].name : "";
  const svcKey = no => !data.svc ? null : data.svc[no] ? no : data.svcLower[String(no).toLowerCase()] || null;
  // Which way is it going? One service can call at a stop in both directions (136 at stop 66271), or twice on one loop (315 there).
  // The feed gives each direction its own entry and marks each bus with its last stop and visit number, but lumps a loop's two calls
  // together. So what you wait for is a "variant": service + last stop + visit. Its "call" is the matching place on the route
  // (services.json): d the direction, i the position in it, visit the how-manieth time that direction stops here.
  function callsOf(key, code) {
    const out = [];
    if (key) data.svc[key].routes.forEach((r, d) => { let n = 0; r.forEach((c, i) => { if (c === code) out.push({ d, i, visit: ++n, end: i === r.length - 1 }); }); });
    return out.sort((a, b) => a.i - b.i || a.d - b.d);
  }
  const boardable = (key, code) => callsOf(key, code).filter(c => !c.end);   // not where the bus ends its trip
  const endOf = (key, c) => { const r = c && data.svc[key].routes[c.d]; return r ? r[r.length - 1] : ""; };
  // The one call that fits what the feed says, or null when it can't be told (then nothing that depends on the direction is claimed).
  function callFor(key, code, { dest, origin, visit }) {
    let list = boardable(key, code);
    if (!list.length) list = callsOf(key, code);
    if (!list.length) return null;
    const R = data.svc[key].routes, last = r => r[r.length - 1];
    if (new Set(list.map(c => c.d)).size > 1) {
      const only = test => { const f = list.filter(c => test(R[c.d], c)); return new Set(f.map(c => c.d)).size === 1 ? f : null; };
      list = (dest && (only(r => last(r) === dest) || only(r => last(r) === dest && r[0] === origin) || only((r, c) => r.indexOf(dest, c.i + 1) > 0))) || (origin && only(r => r[0] === origin)) || [];
    } else if (dest && R.some((r, d) => d !== list[0].d && last(r) === dest) && !R[list[0].d].includes(dest, list[0].i + 1)) return null;   // it says the other direction
    if (list.length > 1) list = list.filter(c => c.visit === visit);
    return list.length === 1 ? list[0] : null;
  }
  // Splits feed entries into variants. Two entries the feed itself can't tell apart become one, marked mixed, and the app says so.
  function variantsAt(list, code) {
    const out = [];
    for (const s of list) {
      const no = String(s.no), key = svcKey(no), ends = key ? data.svc[key].routes.map(r => r[r.length - 1]) : [], byVisit = new Map();
      for (const b of bussesOf(s)) byVisit.set(b.visit, [...(byVisit.get(b.visit) || []), b]);
      if (!byVisit.size) byVisit.set(0, []);
      for (const [visit, buses] of byVisit) {
        const raw = (buses.find(b => ends.includes(b.dest)) || buses.find(b => b.dest) || { dest: "" }).dest;   // a trip cut short still belongs to its direction
        const twin = out.find(v => v.no === no && v.raw === raw && v.visit === visit);
        if (twin) {
          const extra = buses.filter(b => !twin.buses.some(o => o.at === b.at && o.lat === b.lat && o.lng === b.lng));
          if (extra.length) { twin.buses = [...twin.buses, ...extra].sort((a, b) => a.at - b.at); twin.mixed = !twin.call; }
          continue;
        }
        const call = callFor(key, code, { dest: raw, origin: (buses.find(b => b.origin) || { origin: "" }).origin, visit });
        out.push({ no, id: no + "|" + raw + "|" + visit, raw, visit, call, dest: raw || endOf(key, call), buses, mixed: false });
      }
    }
    return out;
  }
  // "To Punggol Int"; for a loop's two calls also where each goes next: "To Serangoon Int via ...".
  function wayText(no, code, o) {
    const key = svcKey(no), calls = boardable(key, code);
    if (!o.dest) return calls.length > 1 || o.mixed ? "Direction not given" : "";
    const name = placeName(o.dest);
    if (!name) return "";
    if (!o.call) return "To " + name + (o.mixed ? " (direction not given" + (o.visit > 1 ? ", 2nd call)" : ")") : o.visit > 1 ? " (2nd call)" : "");
    const alike = calls.filter(c => !sameCall(c, o.call) && endOf(key, c) === endOf(key, o.call)), at = (c, k) => placeName(data.svc[key].routes[c.d][c.i + k] || "");
    if (alike.length) for (let k = 1; at(o.call, k); k++) if (alike.every(c => at(c, k) !== at(o.call, k))) return "To " + name + " via " + at(o.call, k);
    return "To " + name + (alike.length ? " (" + (o.call.visit > 1 ? "2nd" : "1st") + " call)" : "");
  }
  // Every way this service can be caught here: what the feed has now, plus directions on the route with no live times.
  function waysAt(no, code, variants) {
    const key = svcKey(no), out = variants.map(v => ({ dest: v.dest, visit: v.visit, call: v.call, mixed: v.mixed }));
    if (variants.every(v => v.call)) for (const c of boardable(key, code)) {
      if (out.some(o => sameCall(o.call, c))) continue;
      const way = { dest: endOf(key, c), visit: c.visit, call: c }, twin = out.find(o => wayId(o) === wayId(way));
      if (twin) Object.assign(twin, { call: null, mixed: true }); else out.push(way);   // two loops with the same last stop (358): the feed can't tell them apart
    }
    return out.sort((a, b) => wayId(a) < wayId(b) ? -1 : 1);
  }
  function matchWay(list, want, key, code) {
    const exact = list.find(v => v.dest === want.dest && (v.visit || 1) === (want.visit || 1));
    if (exact) return exact;
    const call = want.dest ? callFor(key, code, { dest: want.dest, origin: "", visit: want.visit || 1 }) : null, hits = list.filter(v => sameCall(v.call, call));
    return hits.length === 1 ? hits[0] : null;
  }
  function stopsAway(b, no, code, call) {
    const key = svcKey(no);
    if (!b || !key || !call || !data.stops || !hasPos(b)) return null;
    const r = data.svc[key].routes[call.d], near = [];
    for (let j = 0; j < call.i; j++) { const a = data.stops.byCode[r[j]], c = data.stops.byCode[r[j + 1]]; if (a && c) near.push([segDist(b, a, c), j]); }
    const best = near.reduce((m, x) => !m || x[0] <= m[0] ? x : m, null);
    if (!best || best[0] >= 500) return null;
    // On a loop's second call the bus may be on a road it uses twice: say nothing rather than guess which time round it is.
    if (call.visit > 1 && near.some(x => x[0] < best[0] + 50 && Math.abs(x[1] - best[1]) > 2)) return null;
    return call.i - best[1];
  }
  // Where a bus goes from this stop when the feed has no times for it: the last stop of the direction, or the route's name for a loop.
  function destOf(no, code, call) {
    const key = svcKey(no), r = key && (call ? data.svc[key].routes[call.d] : data.svc[key].routes.find(x => x.includes(code)));
    if (!r) return "";
    if (call && call.end) return "Ends here";
    const way = call ? wayText(no, code, { dest: r[r.length - 1], visit: call.visit, call }) : "";
    return r[0] === r[r.length - 1] && !/ via | call\)$/.test(way) ? (placeName(r[0]) || "") + " loop" : way || "To " + (placeName(r[r.length - 1]) || "stop " + r[r.length - 1]);
  }
  // Chooses the buses for the ring view. An address without a direction gets the first way in a fixed order that has buses, and keeps
  // it while the screen is open (pin). The other direction's times are never shown in its place.
  function chooseRide({ ctx, pin, services, asked }) {
    const no = ctx.bus.toLowerCase(), code = ctx.stop.code, key = svcKey(ctx.bus);
    const all = variantsAt(services.filter(s => String(s.no).toLowerCase() === no), code), choices = waysAt(ctx.bus, code, all);
    let want = ctx.want || pin;
    if (!want && asked) {
      const live = choices.find(c => all.some(v => v.dest === c.dest && v.visit === c.visit && v.buses.length)) || choices[0];
      if (live) want = pin = { dest: live.dest, visit: live.visit };
    }
    const v = (want && matchWay(all, want, key, code)) || (ctx.home && all.length === 1 ? all[0] : null);
    const now = v || (want && (matchWay(choices, want, key, code) || { ...want, call: want.dest ? callFor(key, code, { ...want, origin: "" }) : null })) || null;
    // waiting: the route list is needed to match the address to a direction, and isn't in yet
    return { pin, ride: { v, now, choices, waiting: !v && all.length > 0 && !data.svc && !data.svcFailed } };
  }
  return { stopOf, placeName, svcKey, callsOf, boardable, endOf, callFor, variantsAt, wayText, waysAt, stopsAway, destOf, chooseRide };
}
