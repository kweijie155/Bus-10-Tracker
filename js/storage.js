// What the phone keeps: the saved stops, and the last good replies. `storage` is a function because even touching localStorage
// fails when the phone blocks it.
import { readFeed } from "./feed.js";

// Saved stops: kept on this phone (localStorage), in the order they were saved. The star on a stop page adds or removes one.
const SAVED = "bus10.saved";
// The last good reply for the last few stops is kept on the phone. If the feed can't be reached (no signal, or opening
// the app offline), times from up to 10 minutes ago show, greyed as "Last known", instead of nothing.
const KEEP = "bus10.last", KEEP_FOR = 600000;

export function createStore(storage, time) {
  function readSaved() {
    try { const l = JSON.parse(storage().getItem(SAVED) || "[]"); return Array.isArray(l) ? [...new Set(l.filter(c => typeof c === "string" && /^\d{5}$/.test(c)))] : []; } catch (e) { return []; }
  }
  // True only when the phone really has the new list.
  function writeSaved(list) {
    try { const t = JSON.stringify(list); storage().setItem(SAVED, t); return storage().getItem(SAVED) === t; } catch (e) { return false; }
  }
  function keepReply(code, at, svcs) {
    try {
      const k = JSON.parse(storage().getItem(KEEP) || "{}");
      k[code] = { at, services: svcs };
      storage().setItem(KEEP, JSON.stringify(Object.fromEntries(Object.entries(k).sort((a, b) => b[1].at - a[1].at).slice(0, 10))));
    } catch (e) {}
  }
  function keptReply(code) {
    try {
      const r = JSON.parse(storage().getItem(KEEP) || "{}")[code], age = time.now() - r.at;
      return Number.isFinite(age) && age > -5000 && age < KEEP_FOR ? { at: r.at, services: readFeed(r) } : null;
    } catch (e) { return null; }
  }
  // Left over from the "Keep the screen on" option, removed Dec 2026.
  function forgetOld() { try { storage().removeItem("bus10.wake"); } catch (e) {} }
  return { readSaved, writeSaved, keepReply, keptReply, forgetOld };
}
