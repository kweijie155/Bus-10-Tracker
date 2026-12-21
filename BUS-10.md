# Bus 10 Tracker

A web app with live arrival times for bus 10 at Opp Tg Katong Girls' Sch (stop 82071, towards Kent Ridge), plus a Nearby tab for any stop and any bus (Dec 2026, modelled on the SG Buses app). The owner adds it to their iPhone Home Screen and uses it on the way to work. Hosted on GitHub Pages from `main`, root folder: pushing to `main` is a release, live at https://kweijie155.github.io/Bus-10-Tracker/ about a minute later.

The owner is new to app development. Explain changes in plain words, keep replies short, use a plain hyphen "-" and never an en dash.

## Files

- `index.html` - the whole app: HTML, CSS and JS in one file, no build step. Leaflet loads from cdnjs after the first poll. Map tiles: OneMap "Night" (Singapore Land Authority, no key).
- `stops.json` - all Singapore bus stops, a copy of `https://data.busrouter.sg/v1/stops.min.json` (`{code: [lng, lat, name, road]}`, about 5,200 stops, 80 KB gzipped). Loaded only when the Nearby tab or a stop link is opened. Refresh it now and then by downloading that file over this one.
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
- `#near`: Nearby tab. Saved stops first, then the 15 closest stops by GPS (straight-line distance, walk time at 80 m a minute), or search by stop number, name or road. Location is asked for once per visit; the arrow button asks again. No bus feed calls on this view.
- Saved stops: the star on a stop page. Kept on the phone only, in localStorage `bus10.saved` (a list of stop codes, in the order saved). Saved stops get a small star in the nearby list; 82071 gets a "Your stop" tag.
- `#stop/82079`: every bus with live times at that stop, by service number, minutes to the next three buses, load colours. Rows update in place so a tap is never lost.
- `#stop/82079/31`: the ring view for bus 31 at that stop, with a back link. The Nearby tab returns to whatever was last open there.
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
- Crowding bars are coloured by load everywhere (green seats, amber standing, red crowded). With the phone sideways the ring is sized by the screen height so the countdown stays above the tabs. The refresh icon spins only on a manual refresh (at least 0.6 s, so a tap visibly does something); tapping a status pill refreshes too. VoiceOver reads the countdown as words (`#heroSr`) and status changes are announced once (`#announce`).

## Design

Direction "Night ring" (Dec 2026, replaced "Katong tiles" at the owner's request): a dark dashboard in the style of the Oura ring app. Background #0A0C10 with a soft glow at the top, cards #11141B-#161A23 with hairline borders, large rounded tabular numerals (SF Pro Rounded on iPhone, weight 500 so they read outdoors). Bus colours: 1 blue #8EA6FF, 2 mint #5FD3B3, 3 pink #F29DB8; status green #5FD38F, amber #E9B75F, red #F27A7D. The countdown sits inside a progress ring. No tile motif. The owner chose to keep: the countdown as the main answer, buses 2 and 3, the approach line, crowding and deck info, the map. They dropped the walk-time "Leave in" helper. Design skills in use: Impeccable (pbakaus/impeccable) and UI UX Pro Max.

## Testing

```
cd tests && npm install && npm test     # 67 checks, prints ALL PASSED
npm run capture                         # screenshots of every state into .impeccable/review/
```

Run `npm test` before every push and look at the captures after any visual change. Set `CHROME=/path/to/chrome` to use an installed Chrome. Real Safari on an iPhone has never been tested; ask the owner to check on the phone.

## Related, not in this repo

A Claude Home Screen widget for the same stop exists in the Claude app (not here). Changes to it are made in the Claude app.
