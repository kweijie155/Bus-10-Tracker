// First and last buses, from firstlast.json. Pure: the time is always passed in.
import { clock } from "./format.js";

// First and last buses. firstlast.json lists, per stop, "10 0541 2340 0539 2341 0540 =": the weekday, Saturday and Sunday first and
// last bus. "=" means as on weekdays, "-" no bus that day. A last bus after midnight belongs to the day before.
// The app has no list of public holidays, so it says their times may differ.
const sgFmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Singapore", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" });
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], DAYNAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function sgNow(ms) { const p = {}; sgFmt.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; }); return { day: DAYS.indexOf(p.weekday), min: (+p.hour % 24) * 60 + +p.minute }; }
export const kindOf = day => day === 0 ? 2 : day === 6 ? 1 : 0;   // weekday, Saturday, Sunday
const hhmm = t => /^\d{4}$/.test(t || "") ? +t.slice(0, 2) * 60 + +t.slice(2) : null;
export const fmtMin = m => clock(Date.UTC(2020, 0, 1, 0, ((m % 1440) + 1440) % 1440) - 8 * 3600000);
// [first, last] in minutes from that day's midnight (the last can pass midnight), or null with no bus that day.
function spanOf(t, k) {
  const f = hhmm(t[1 + 2 * k] === "=" ? t[1] : t[1 + 2 * k]), l = hhmm(t[2 + 2 * k] === "=" ? t[2] : t[2 + 2 * k]);
  return f == null || l == null ? null : [f, l < f ? l + 1440 : l];
}
// Is this bus running at this stop now? If not, when is the next first bus? If so, is the last bus within 30 min? null if not listed.
// After midnight, while last night's buses still run, "today" is still last night's day.
function runNow(t, ms) {
  const { day, min } = sgNow(ms), now = spanOf(t, kindOf(day)), yday = (day + 6) % 7, late = spanOf(t, kindOf(yday));
  const inToday = !!now && min >= now[0] - 10 && min <= now[1] + 5, inYday = !inToday && !!late && min + 1440 <= late[1] + 5;
  const res = { day, kind: kindOf(inYday ? yday : day), today: inYday ? late : now, running: inToday || inYday, lastAt: null, next: null };
  if (res.running) { const last = inToday ? now[1] : late[1] - 1440; if (last - min <= 30) res.lastAt = last; }
  else if (now && min < now[0]) res.next = { min: now[0], days: 0 };
  else for (let i = 1; i <= 7 && !res.next; i++) { const w = spanOf(t, kindOf((day + i) % 7)); if (w) res.next = { min: w[0], days: i }; }
  return res;
}
const KIND = ["Weekday", "Saturday", "Sunday"];
export const basis = tt => KIND[tt.kind] + " timetable" + (tt.kind !== 2 || (tt.next && kindOf((tt.day + tt.next.days) % 7) !== 2) ? ". Public holidays may differ." : "");
export const nextText = tt => { const at = tt.sure ? "at " : "from "; return !tt.next ? "" : (tt.next.days === 0 ? at : tt.next.days === 1 ? "tomorrow " + at : "on " + DAYNAME[(tt.day + tt.next.days) % 7] + " " + at) + fmtMin(tt.next.min); };

export function createTimetable(data, { callsOf, svcKey }) {
  // The timetable rows for a bus here. With several, firstlast.json lists them in the order of the stop's position on the route, whatever
  // the direction (checked against the rows of neighbouring stops, Dec 2026: 618 of 619 clear cases), so a known call picks its own.
  // sure: false when the direction can't be told; then only what holds for every row may be said.
  function hoursFor(code, no, call) {
    const rows = data.firstlast && data.firstlast[code] ? data.firstlast[code].map(x => x.split(" ")).filter(t => t[0].toLowerCase() === String(no).toLowerCase()) : [];
    if (!rows.length) return null;
    const calls = callsOf(svcKey(no), code), k = call ? calls.findIndex(c => c.d === call.d && c.i === call.i) : -1;
    if (k >= 0 && calls.length === rows.length && calls.filter(c => c.i === call.i).length === 1) return { rows: [rows[k]], sure: true };
    return { rows, sure: rows.length === 1 && (!!call || !calls.length) };
  }
  function timetable(code, no, call, ms) {
    const h = hoursFor(code, no, call);
    if (!h) return null;
    const all = h.rows.map(t => runNow(t, ms)), res = { ...all[0], sure: h.sure };
    if (!h.sure) {
      const spans = all.map(x => x.today).filter(Boolean), nexts = all.map(x => x.next).filter(Boolean).sort((a, b) => a.days - b.days || a.min - b.min);
      Object.assign(res, { running: all.some(x => x.running), lastAt: null, next: nexts[0] || null, today: spans.length ? [Math.min(...spans.map(x => x[0])), Math.max(...spans.map(x => x[1]))] : null });
    }
    return res;
  }
  return { hoursFor, timetable };
}
