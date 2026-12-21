# Bus 10 Tracker

A one-screen web app with live arrival times for bus 10 at Opp Tg Katong Girls' Sch (stop 82071, towards Kent Ridge). The owner adds it to their iPhone Home Screen and uses it on the way to work. Hosted on GitHub Pages from `main`, root folder: pushing to `main` is a release, live at https://kweijie155.github.io/Bus-10-Tracker/ about a minute later.

The owner is new to app development. Explain changes in plain words, keep replies short, use a plain hyphen "-" and never an en dash.

## Files

- `index.html` - the whole app: HTML, CSS and JS in one file, no build step. Leaflet loads from cdnjs after the first poll.
- `manifest.webmanifest`, `icon-180.png`, `icon-512.png` - Home Screen app setup.
- `PRODUCT.md` - who it's for and what must stay (read before design changes).
- `.impeccable/surfaces/index-html.md` - the chosen design direction ("Katong tiles") for the Impeccable skill.
- `tests/` - headless Chrome tests with a mocked feed. Not part of the site.

## Data

- Feed: `https://arrivelah2.busrouter.sg/?id=82071` (keyless proxy of LTA DataMall Bus Arrival, CORS open, cached 15 s). Reply: `{services:[{no, operator, next, subsequent, next2, next3}]}`; each bus has `time` (ISO +08:00), `load` SEA/SDA/LSD, `type` SD/DD/BD, `feature` WAB, `monitored` 1/0, `lat`, `lng`.
- Stop 82071 is at 1.30726, 103.89545. Never add an LTA AccountKey or any secret: the repo and site are public.

## Behaviour that tests protect

- Polls every 15 s while visible, 8 s retry on failure, pauses when hidden, refetches on visibility, `online` and `pageshow`. One request at a time; each has 8 s in total, body included (a stalled reply once froze polling while showing "Live").
- Status: green "Live" only when the last good reply is under 45 s old; amber "Updating"/"Offline"; red when failing over 60 s. Old data greys the hero, tiles and cards under "Last known". No data and no feed shows "Offline", never "None".
- Buses sorted by time, kept 2 min past ETA, "Now" from 1 min before. Clock times always in Asia/Singapore. 1 h or more uses a smaller size so it fits.
- Approach line: 15 tiles over a span of 30/45/60/90 min; buses 1-3 fill tiles in cobalt, jade, rose (same colours as cards and map pins).
- `[hidden]{display:none!important}` exists because component `display` rules used to override `hidden`.

## Design

Direction "Katong tiles": Peranakan tile and shophouse colours of the stop's neighbourhood. Cobalt #1D3F8F, jade #13795B, rose #C23B63 on glazed white #F2F5FA with grout #D7DFEC; system sans with heavy tabular numerals; one four-petal tile motif in the header edge and faintly in empty tiles. The owner chose to keep: the countdown as the main answer, buses 2 and 3, the approach line, crowding and deck info, the map. They dropped the walk-time "Leave in" helper. Design skills in use: Impeccable (pbakaus/impeccable) and UI UX Pro Max.

## Testing

```
cd tests && npm install && npm test     # 28 checks, prints ALL PASSED
npm run capture                         # screenshots of every state into .impeccable/review/
```

Run `npm test` before every push and look at the captures after any visual change. Set `CHROME=/path/to/chrome` to use an installed Chrome. Real Safari on an iPhone has never been tested; ask the owner to check on the phone.

## Related, not in this repo

A Claude Home Screen widget for the same stop exists in the Claude app (not here). Changes to it are made in the Claude app.
