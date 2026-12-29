// Small helpers for building the page.
export const $ = id => document.getElementById(id);
export const setText = (e, t) => { if (e.textContent !== t) e.textContent = t; };
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// Rebuilds a list, keeping keyboard focus on the row that had it.
export function swap(ul, kids) {
  const at = ul.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
  ul.replaceChildren(...kids);
  if (at) { const a = [...ul.querySelectorAll("a")].find(x => x.getAttribute("href") === at) || ul.closest(".view").querySelector("h1"); a.focus({ preventScroll: true }); }
}
export const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
// Puts new pieces in a box only when they say something new, and gives back the ones that weren't there before (null: nothing changed).
export function fill(box, kids) {
  const say = k => k.className + k.textContent, key = kids.map(say).join("|");
  if (box.dataset.key === key) return null;
  const had = new Set([...box.children].map(say));
  box.dataset.key = key; box.replaceChildren(...kids);
  return kids.filter(k => !had.has(say(k)));
}
// A switch with two or more buttons: tells the CSS which one is on, so the highlight can slide there.
export function slideSwitch(box) {
  const on = [...box.children].filter(b => !b.hidden), i = on.findIndex(b => b.getAttribute("aria-pressed") === "true");
  box.classList.toggle("none", i < 0); box.style.setProperty("--n", on.length); if (i >= 0) box.style.setProperty("--i", i);
}
// Load word and how many of the three pips are filled.
export const LOAD = { SEA: ["Seats free", 1], SDA: ["Standing", 2], LSD: ["Crowded", 3] };
export const TYPE = { DD: "Double deck", SD: "Single deck", BD: "Bendy bus" };
export function pips(n, k) { const p = el("span", "pips " + (k || "")); p.setAttribute("aria-hidden", "true"); for (let i = 1; i <= 3; i++) p.append(el("i", i <= n ? "f" : "")); return p; }
export function loadEl(b, cls) { const L = LOAD[b.load]; if (!L) return null; const s = el("span", cls); s.append(pips(L[1], b.load), L[0]); return s; }
// A short message above the tabs, also read out by VoiceOver. It never takes the focus.
let tellTimer = 0;
export function tell(text) {
  clearTimeout(tellTimer); $("toast").classList.remove("bye"); setText($("toast"), text);
  if (text) tellTimer = setTimeout(() => { $("toast").classList.add("bye"); tellTimer = setTimeout(() => tell(""), 220); }, 6000);
}
