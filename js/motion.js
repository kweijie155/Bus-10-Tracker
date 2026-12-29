// Motion: short one-off animations the browser plays by itself, so nothing ever waits for them and a tap always counts. They only move,
// scale and fade. All are skipped with Reduce Motion, and while the app is in the background.
import { el } from "./dom.js";

const EASE = "cubic-bezier(.16,1,.3,1)";   // the same curve as --ease in app.css: quick to start, soft to land
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const still = () => calm.matches || document.hidden;
// True while one screen slides or fades into the next: what is on it has already made its entrance.
const moving = () => "nav" in document.documentElement.dataset;
export function play(e, frames, opts = {}) { return !e || still() ? null : e.animate(frames, { duration: 300, easing: EASE, fill: "backwards", ...opts }); }

// Small things that turn up on a screen that is already there.
export const appear = (e, delay = 0) => moving() ? null : play(e, [{ opacity: 0, transform: "scale(.94)" }, {}], { delay });
export const slideIn = (e, x, delay = 0) => play(e, [{ opacity: 0, transform: `translateX(${x}px)` }, {}], { duration: 420, delay });
// Things that arrive together come in as a wave: the gaps shrink, and from the sixth on they all come at once.
const WAVE = [0, 45, 80, 105, 125, 140];
export function rise(list, y = 14) {
  if (moving()) return;
  [...list].forEach((e, i) => play(e, [{ opacity: 0, transform: `translateY(${i ? y * .7 : y}px)` }, {}], { duration: 420, delay: WAVE[Math.min(i, WAVE.length - 1)] }));
}
// Rows that stay slide to their new place when one above them comes or goes. Call it before the change, and what it returns after.
export function settle(list) {
  if (still()) return () => {};
  const was = new Map([...list].map(e => [e, e.getBoundingClientRect().top]));
  return () => was.forEach((top, e) => { const d = e.isConnected ? top - e.getBoundingClientRect().top : 0; if (Math.abs(d) > 1 && Math.abs(d) < innerHeight) play(e, [{ transform: `translateY(${d}px)` }, {}], { duration: 320 }); });
}
// The bars of a crowding meter fill one after another.
export const fillPips = (box, delay = 0) => moving() || box.querySelectorAll(".pips .f").forEach((e, i) => play(e, [{ opacity: 0, transform: "scaleY(.3)" }, {}], { duration: 360, delay: delay + i * 60 }));

// A number whose changed digits roll, like the timer on an iPhone: down when it goes down, up when it goes up. The text on the page is the
// new number from the start; the old digit is only drawn on top of it as it leaves.
const DIGITS = /^[\d:]+$/;
export function roll(e, text) {
  const old = e.textContent;
  if (old === text) return;
  if (!DIGITS.test(text)) { e.textContent = text; if (DIGITS.test(old)) blurIn(e, old); return; }
  const up = Number(text.replaceAll(":", "")) > Number(old.replaceAll(":", "")), cells = [...text].map(c => { const s = el("span", c === ":" ? "" : "d"); s.append(el("i", "", c)); return s; });
  let now = [...e.children];
  if (now.length !== cells.length) { e.replaceChildren(...cells); now = cells; }
  if (!DIGITS.test(old)) { now.forEach((s, i) => { s.firstChild.textContent = text[i]; }); return void blurIn(e, old); }
  for (let i = 0; i < text.length; i++) {
    const s = now[i], was = old[old.length - text.length + i] || "";
    if (was === text[i]) continue;
    s.firstChild.textContent = text[i];
    if (still() || text[i] === ":") continue;
    s.dataset.was = was === ":" ? "" : was;
    play(s.firstChild, [{ opacity: 0, transform: `translateY(${up ? 45 : -45}%)` }, {}], { duration: 280 });
    play(s, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${up ? -45 : 45}%)` }], { duration: 280, pseudoElement: "::after" });
  }
}
// A time that takes the place of a word or a dash. In a row or on a screen that is only just arriving, that is entrance enough.
const blurIn = (e, old) => !old || moving() ? null : play(e, [{ opacity: 0, transform: "scale(.94)", filter: "blur(6px)" }, { opacity: 1, filter: "blur(0)", offset: .6 }, {}], { duration: 380 });
