// Distances and places on a line. Pure sums, nothing from the page.
export const km = (a, b) => { const t = x => x * Math.PI / 180, dLat = t(b.lat - a.lat), dLng = t(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLng / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
export const hasPos = b => b.lat > 0.5 && b.lng > 100;
// How many stops the bus still has to call at before this one, from its GPS position and the order of stops on its route:
// the bus is on the stretch between two stops nearest to it (within 500 m), before this stop.
export const flat = (p, o) => [(p.lng - o.lng) * 111320 * Math.cos(o.lat * Math.PI / 180), (p.lat - o.lat) * 110574];
export function segDist(p, a, b) { const [ax, ay] = flat(a, p), [bx, by] = flat(b, p), dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; return Math.hypot(ax + t * dx, ay + t * dy); }
export function decode(str) {
  const out = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) { let sh = 0, v = 0, b; do { b = str.charCodeAt(i++) - 63; v |= (b & 31) << sh; sh += 5; } while (b >= 32); const dv = v & 1 ? ~(v >> 1) : v >> 1; if (which) lng += dv; else lat += dv; }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}
// The shapes are simplified (bus 10's 74 stops have 120 points, some 1.7 km apart), so places are matched to the road
// between two points, never to the nearest point. Returns the stretch (from point k to k + 1) nearest to p, and how far off it is.
export function nearestSeg(pts, p, to) { let best = Infinity, k = 0; for (let i = 0; i < to; i++) { const d = segDist(p, { lat: pts[i][0], lng: pts[i][1] }, { lat: pts[i + 1][0], lng: pts[i + 1][1] }); if (d <= best) { best = d; k = i; } } return [k, best]; }
// Where the road passes the stop. A loop passes it once per visit; if the passes can't be told apart, there is no line rather than a wrong one.
export function passOf(pts, st, call, visits) {
  if (visits < 2) return nearestSeg(pts, st, pts.length - 1)[0];
  const runs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segDist(st, { lat: pts[i][0], lng: pts[i][1] }, { lat: pts[i + 1][0], lng: pts[i + 1][1] }), last = runs[runs.length - 1];
    if (d > 60) continue;
    if (last && last.end === i - 1) { last.end = i; if (d < last.d) Object.assign(last, { d, i }); } else runs.push({ d, i, end: i });
  }
  return runs.length === visits ? runs[call.visit - 1].i : -1;
}
