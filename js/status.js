// The status pill, and telling VoiceOver once when the feed drops or comes back.
import { $, setText } from "./dom.js";
import { ago } from "./format.js";
import { feedState } from "./feed.js";

export function createStatus({ app }) {
  let lastMood = "";
  // The status pill: green "Live" only while the last good reply is fresh; older data turns amber, failures red.
  function status(now) {
    const age = now - app.fetchedAt, state = feedState(app, now), stale = state === "updating", ok = state === "fresh";
    const cls = "dot " + (!app.fetchedAt ? (app.failing ? "bad" : "") : app.failing ? (age > 60000 ? "bad" : "warn") : stale ? "warn" : "ok") + (ok && age < 1600 ? " ping" : "");
    const txt = !app.fetchedAt ? (app.failing ? "Can't reach the live feed. Retrying" : "Getting live times")
      : app.failing ? "Offline, last update " + ago(age) : stale ? "Updating, last update " + ago(age) : "Live, updated " + ago(age);
    ["dot", "sDot"].forEach(id => { $(id).className = cls; });
    ["fresh", "sFresh"].forEach(id => setText($(id), txt));
    const mood = !app.fetchedAt ? (app.failing ? "off" : "") : app.failing ? "off" : stale ? "old" : "live";
    if (mood && lastMood && mood !== lastMood) setText($("announce"), { live: "Live times are back.", old: "Times are getting old.", off: "Offline. Showing the last known times." }[mood]);
    if (mood) lastMood = mood;
  }
  return { render: status };
}
