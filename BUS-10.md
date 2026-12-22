# Bus 10 Tracker

A web app with live arrival times for bus 10 at Opp Tg Katong Girls' Sch (stop 82071, towards Kent Ridge), plus a Nearby tab for any stop and any bus (Dec 2026, modelled on the SG Buses app). The owner adds it to their iPhone Home Screen and uses it on the way to work. Hosted on GitHub Pages from `main`, root folder: pushing to `main` is a release, live at https://kweijie155.github.io/Bus-10-Tracker/ about a minute later.

The owner is new to app development. Explain changes in plain words, keep replies short, use a plain hyphen "-" and never an en dash.

## Files

- `index.html` - the whole app: HTML, CSS and JS in one file, no build step. Leaflet loads from cdnjs after the first poll. Map tiles: OneMap "Night" (Singapore Land Authority, no key).
- `sw.js` - service worker so the app opens offline (Dec 2026). The page is fetched from the network first (3 s limit), else the saved copy; the other files of the site and Leaflet are served from the saved copy and refreshed in the background. The bus feed and map tiles are never saved. Raise `CACHE` (`bus10-v1`) to throw away every saved copy.
- Data files from busrouter.sg (copies of `https://data.busrouter.sg/v1/<name>.min.json`, refresh them now and then by downloading each over the old one):
  - `stops.json` - all Singapore bus stops (`{code: [lng, lat, name, road]}`, about 5,200 stops, 80 KB gzipped).
  - `services.json` - every bus service (`{no: {name, routes: [[stop codes, direction 1], [direction 2]]}}`, 51 KB gzipped). Used for bus search, the route list, "To <terminus>" and stops away.
  - `firstlast.json` - first and last bus per stop (`{stop: ["10 0541 2340 0539 2341 0540 =", ...]}`: weekday, Saturday, Sunday first and last; `=` same as weekday, `-` no bus that day; 250 KB gzipped). Interchanges list a service twice; the earliest first bus is used.
  - `routes.json` - the road shape of each route (an encoded polyline per direction, same order as `services.json`, 150 KB gzipped). Only for the line on the map, loaded with the map.
  - `stops.json`, `services.json` and `firstlast.json` load after the first poll (so they never slow the first countdown), or at once on the Nearby tab.
- `manifest.webmanifest`, `icon-180.png`, `icon-512.png` - Home Screen app setup (dark ring icon, Dec 2026).
- `PRODUCT.md` - who it's for and what must stay (read before design changes).
- `.impeccable/surfaces/index-html.md` - the chosen design direction ("Night ring") for the Impeccable skill.
- `tests/` - headless Chrome tests with a mocked feed. Not part of the site.

## Data

- Feed: `https://arrivelah2.busrouter.sg/?id=<stop code>` (keyless proxy of LTA DataMall Bus Arrival, CORS open, cached 15 s). Reply: `{services:[{no, operator, next, subsequent, next2, next3}]}`; each bus has `time` (ISO +08:00), `load` SEA/SDA/LSD, `type` SD/DD/BD, `feature` WAB, `monitored` 1/0, `lat`, `lng`.
- Stop 82071 is at 1.30726, 103.89545. Never add an LTA AccountKey or any secret: the repo and site are public.
- Map tiles: `https://www.onemap.gov.sg/maps/tiles/Night/{z}/{x}/{y}.png` (zoom 11-19, Singapore only, keyless, attribution with the OneMap logo required). CARTO basemaps were dropped in Dec 2026: they now return an "API key required" picture with HTTP 200, which left the map blank while the tests still passed.

## Views and addresses

- `#` (or none): the Bus 10 tab, bus 10 at 82071. The ring view.
- `#near`: Nearby tab. Saved stops first, then the 15 closest stops by GPS (straight-line distance, walk time at 80 m a minute), or search by stop number, name or road. Location is asked for once per visit; the arrow button asks again. The only feed calls here are for saved stops (below).
- Saved stops: the star on a stop page. Kept on the phone only, in localStorage `bus10.saved` (a list of stop codes, in the order saved). Saved stops get a small star in the nearby list; 82071 gets a "Your stop" tag.
- `#stop/82079`: every bus with live times at that stop, by service number, minutes to the next three buses, load colours. Rows update in place so a tap is never lost.
- `#stop/82079/31`: the ring view for bus 31 at that stop, with a back link. The Nearby tab returns to whatever was last open there.
- `#bus/10`: the route of a bus, every stop in order with a line down the side, opened from bus search. Two buttons switch direction (loop services have one); it opens on the direction with the stop closest to you, scrolled to it ("Closest, 30 m"), and 82071 is tagged "Your stop". Tapping a stop opens its ring view, whose back link returns to the route.
- Search on the Nearby tab also matches bus numbers ("10", "43e", "bus 31"): up to 5 buses at the top under "Buses", exact match first, each with its closest stop to you.
- Saved stops show live times right on the Nearby tab: up to 4 buses as "31 Now", "10 5 min" and "+N more". They are fetched one stop at a time every 30 s while the tab is open (only then), and grey out when over 90 s old.
- Back links step back in history (no pile-up), and each screen keeps its scroll position when you return to it or switch tabs. Tapping the tab you're already on scrolls to the top.
- Screen changes slide (deeper screens in from the right) or fade (between tabs), using View Transitions; skipped when the browser lacks them or Reduce Motion is on. Taps during the 0.34 s slide are ignored, as in iPhone apps.
- The feed is fetched for one stop at a time. Changing stop drops the old data at once ("Getting live times"), so another stop's times never show as live.

## Behaviour that tests protect

- Polls every 15 s while visible, 8 s retry on failure, pauses when hidden, refetches on visibility, `online` and `pageshow`. One request at a time; each has 8 s in total, body included (a stalled reply once froze polling while showing "Live").
- Status: green "Live" only when the last good reply is under 45 s old; amber "Updating"/"Offline"; red when failing over 60 s. Old data greys the hero, tiles and cards under "Last known". No data and no feed shows "Offline", never "None".
- Buses sorted by time, kept 2 min past ETA, "Now" from 1 min before. Clock times always in Asia/Singapore. 1 h or more uses a smaller size so it fits.
- Approach line: dots for buses 1-3 sliding towards "Now" over a span of 30/45/60/90 min, never overlapping, in blue, mint, pink (same colours as cards and map pins).
- Ring: closes as bus 1 comes within 30 min, with a dot riding the end of the arc (hidden when the bus is over 30 min away); one soft pulse when it turns "Now"; empty when there is no bus; grey with old data. With no bus the cards and approach line are hidden, so the ring says it once.
- `[hidden]{display:none!important}` exists because component `display` rules used to override `hidden`.
- No visible scroll bar: the page itself never scrolls. `.app` is fixed to the screen and the views scroll inside `#scroller`, which is 40 px wider than the screen so its bar sits off screen (iPhone Safari always shows the bar on the main page and a page can't turn it off). Headers stick to the top and get a blurred backing once scrolled. Tests and captures make the window as tall as `#scroller` for full-length pictures.
- Timetable (`firstlast.json`, Singapore time): under the cards "Today: first bus 5:41 AM, last bus 11:40 PM"; amber "Last bus at 11:40 PM" plus a "Last bus" chip from 30 min before it; "No bus 10 here today" when there's none. Outside the hours (with 10 min slack before the first bus and 5 min after the last, and last night's window still counting after midnight) and with no live bus, the ring says "Not running" and "First bus at 5:41 AM" (or "tomorrow at", "on Sunday at"). Public holidays are treated as normal days.
- Stops away: from the bus's GPS, the nearest point on the route's stop line (a segment between stops, not a single stop, because the shapes are simplified and stops can be 700 m from the closest shape point), only behind your stop and within 500 m of the road. Shown as "5 stops away" under the ring and on the cards; without it the cards say "Live GPS" or "Scheduled". The map draws the road from the farthest tracked bus (of the first 3) to your stop, grey with old data.
- A stop page lists the buses with no live times under "Other buses here": "Not running · first bus at 5:41 AM" or "No live times right now".
- Offline: every good reply is kept in localStorage `bus10.last` (10 stops at most). When a poll fails and there's no data, a reply under 10 min old is shown greyed under "Last known" with "Offline, last update 6 s ago". Never shown as live.
- Home Screen app gap (Dec 2026): on the owner's iPhone (iOS 26) the Home Screen app left an empty band about 60 pt tall under the tabs, a WebKit bug with the `black-translucent` status bar and `viewport-fit=cover`. Nothing can draw in that band: moving the tabs down into it only cut off their labels. Fixed on the owner's phone (confirmed Dec 2026): the status bar style is now `black` (opaque; may need the app removed and added to the Home Screen again to take effect), the page is sized with `100vh` in the Home Screen app (`html.standalone`), and `fitScreen()` adds `html.short` when the page still stops short of the screen, which drops the tabs' bottom padding. The tab bar is slim at the owner's request (about 76 pt with the home bar, was 97; 57 and 63 sat too close to the home bar): only the safe area beyond 5 px is kept under the labels, which sit either side of the home bar.
- Crowding bars are coloured by load everywhere (green seats, amber standing, red crowded). With the phone sideways the ring is sized by the screen height so the countdown stays above the tabs. The refresh icon spins only on a manual refresh (at least 0.6 s, so a tap visibly does something); tapping a status pill refreshes too. The footer holds only "Keep the screen on" (Screen Wake Lock, remembered in localStorage `bus10.wake`); the owner removed the explanation text under it in Dec 2026. VoiceOver reads the countdown as words (`#heroSr`) and status changes are announced once (`#announce`).

## Design

Direction "Night ring" (Dec 2026, replaced "Katong tiles" at the owner's request): a dark dashboard in the style of the Oura ring app. Background #0A0C10 with a soft glow at the top, cards #11141B-#161A23 with hairline borders, large rounded tabular numerals (SF Pro Rounded on iPhone, weight 500 so they read outdoors). Bus colours: 1 blue #8EA6FF, 2 mint #5FD3B3, 3 pink #F29DB8; status green #5FD38F, amber #E9B75F, red #F27A7D. The countdown sits inside a progress ring. No tile motif. The owner chose to keep: the countdown as the main answer, buses 2 and 3, the approach line, crowding and deck info, the map. They dropped the walk-time "Leave in" helper. Design skills in use: Impeccable (pbakaus/impeccable) and UI UX Pro Max.

## Testing

```
cd tests && npm install && npm test     # 84 checks, prints ALL PASSED
npm run capture                         # screenshots of every state into .impeccable/review/
```

Each test run gets a fresh browser profile with the service worker turned off (so it never serves an old copy), except the offline check, which switches the test server off and reloads. `firstlast.json` is mocked so the tests don't depend on the time of day.

Run `npm test` before every push and look at the captures after any visual change. Set `CHROME=/path/to/chrome` to use an installed Chrome. Real Safari on an iPhone has never been tested; ask the owner to check on the phone.

## Related, not in this repo

A Claude Home Screen widget for the same stop exists in the Claude app (not here). Changes to it are made in the Claude app.
