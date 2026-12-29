// Addresses, Back, the slide between screens, and where scroll and keyboard focus go. What a screen shows is up to app.js (enter).
import { $ } from "./dom.js";

// Views follow the address: "" is bus 10, "#near" the nearby list, "#stop/82071" a stop, "#stop/82071/10" a bus at a stop,
// "#stop/66271/136/65009" the same for one direction (by its last stop; ".2" after it for a loop's second call), "#bus/10" a route.
export function parseRoute(hash) {
  let h = "";
  try { h = decodeURIComponent(hash.replace(/^#\/?/, "")); } catch (e) {}
  const m = h.match(/^stop\/(\d{5})(?:\/([0-9A-Za-z]{1,5})(?:\/(\w{4,6}|-)(?:\.([1-9]))?)?)?$/), b = h.match(/^bus\/([0-9A-Za-z]{1,5})$/);
  return h === "near" ? { view: "near" } : b ? { view: "route", bus: b[1] }
    : m ? { view: m[2] ? "bus" : "stop", code: m[1], bus: m[2], want: m[3] ? { dest: m[3] === "-" ? "" : m[3], visit: +m[4] || 1 } : null } : { view: "home" };
}
const sameRing = (a, b) => a.view === "bus" && b.view === "bus" && a.code === b.code && a.bus === b.bus;   // only the direction differs
const depth = r => ({ home: 0, near: 1, stop: 2, route: 2, bus: 3 })[r.view];

export function createNavigation({ app, enter, entered }) {
  // trail: the screens visited in this session, so Back can step back instead of piling up history. memo: scroll position per screen.
  const trail = [], memo = {}, sc = $("scroller");
  let onScreen = "", keep = false;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  // Keyboard and VoiceOver follow the screen: focus goes to the new screen's heading, or on the way back to the row you came from.
  function focusScreen(from) {
    const view = document.querySelector(".view:not([hidden])"), links = from ? [...view.querySelectorAll("main a[href]")] : [];
    const row = links.find(a => a.getAttribute("href") === from) || links.find(a => a.getAttribute("href").split("/").slice(0, 3).join("/") === from.split("/").slice(0, 3).join("/"));
    (row || view.querySelector("h1")).focus({ preventScroll: true });
    if (row) row.scrollIntoView({ block: "nearest" });
  }
  function go() {
    const hash = location.hash || "#", from = onScreen, popped = trail.length > 1 && trail[trail.length - 2] === hash;
    if (from === hash) { keep = false; return; }   // two quick steps end up here twice
    const next = parseRoute(hash), turn = !!from && sameRing(app.route, next);
    if (from) memo[from] = sc.scrollTop;
    if (popped) trail.pop(); else if (turn) trail[trail.length - 1] = hash; else trail.push(hash);
    onScreen = hash;
    app.route = next;
    enter(trail[trail.length - 2]);
    const back = (popped || keep) && memo[hash] != null;   // back or a tab switch returns to the same place; a new screen starts at the top
    if (!turn) sc.scrollTop = back ? memo[hash] : 0;
    keep = false;
    entered(back);
    if (from && !turn) focusScreen(popped ? from : "");
    sc.classList.toggle("scrolled", sc.scrollTop > 4);
  }
  let moving = null, named = null;
  // The bus number travels with you: from the row you tapped to the header of the next screen, and back into its row.
  const numberIn = hash => { const view = document.querySelector(".view:not([hidden])"), row = hash && [...view.querySelectorAll("main a[href]")].find(a => a.getAttribute("href") === hash); return row && row.querySelector(".badge") || view.querySelector(".top .plate"); };
  const name = e => { if (named) named.style.viewTransitionName = ""; named = e; if (e) e.style.viewTransitionName = "plate"; };
  function navigate() {
    const next = parseRoute(location.hash), cur = app.route;
    if (!document.startViewTransition || calm.matches || sameRing(cur, next)) return go();
    const kind = (cur.view === "home") !== (next.view === "home") ? "fade" : depth(next) > depth(cur) ? "push" : depth(next) < depth(cur) ? "pop" : "fade";
    document.documentElement.dataset.nav = kind;
    document.documentElement.dataset.side = next.view === "home" ? "left" : "right";
    const was = onScreen, from = kind === "fade" ? null : numberIn(location.hash);
    name(from);
    const t = document.startViewTransition(() => {
      go();
      const to = from && numberIn(kind === "pop" ? was : "");
      name(to && to.textContent === from.textContent ? to : null);
    });
    moving = t;
    t.ready.catch(() => {});   // skipped when the next screen comes before this one has finished sliding in
    t.finished.catch(() => {}).then(() => { if (moving === t) { moving = null; delete document.documentElement.dataset.nav; name(null); } });
  }
  function goBack(e) {
    const target = e.currentTarget.getAttribute("href");
    e.preventDefault();
    if (trail.length > 1 && trail[trail.length - 2] === target) history.back(); else location.replace(target);
  }
  // Tapping the tab you're already on scrolls back to the top, as in iPhone apps (the status bar tap can't reach a scrolling panel).
  const toTop = e => { e.preventDefault(); sc.scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" }); };
  // The Nearby tab returns to the stop or bus you last had open there; tapping it again goes back to the list.
  $("tabNear").addEventListener("click", e => { const { view } = app.route; if (view === "near") return toTop(e); keep = view === "home"; if (keep && app.lastNear !== "#near") { e.preventDefault(); location.hash = app.lastNear; } });
  $("tabHome").addEventListener("click", e => { if (app.route.view === "home") return toTop(e); keep = true; });
  document.querySelectorAll(".back").forEach(a => a.addEventListener("click", goBack));
  sc.addEventListener("scroll", () => sc.classList.toggle("scrolled", sc.scrollTop > 4), { passive: true });
  // The page itself doesn't scroll, only the panel inside it, so until something in the panel has focus the scrolling keys are passed on to it.
  addEventListener("keydown", e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || sc.contains(e.target)) return;
    const page = sc.clientHeight * .85, by = { PageDown: page, PageUp: -page, ArrowDown: 60, ArrowUp: -60, Home: -1e6, End: 1e6, " ": e.shiftKey ? -page : page }[e.key];
    if (by) { e.preventDefault(); sc.scrollBy({ top: by, behavior: calm.matches ? "auto" : "smooth" }); }
  });
  // The focus outline shows only while a keyboard is in use: a key turns it on (typing in the search box doesn't), a tap or click off.
  const keys = on => document.documentElement.classList.toggle("keys", on);
  addEventListener("keydown", e => { if (e.key === "Tab" || e.target.tagName !== "INPUT") keys(true); }, true);
  addEventListener("pointerdown", () => keys(false), true);
  addEventListener("hashchange", navigate);
  return { start: go };
}
