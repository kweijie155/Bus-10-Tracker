# Bus 10 Tracker

Live arrival times for bus 10 at Opp Tg Katong Girls' Sch (stop 82071), towards Kent Ridge. While it's open, it refreshes every 15 seconds and shows:

- a countdown to the next bus, the bus after next and the one after that
- how full each bus is (seats free, standing, crowded) and whether its time is GPS-tracked or scheduled
- where buses 1, 2 and 3 are on a line counting down to the stop
- a map with the stop and the buses on their way

A second tab, Nearby, lists the bus stops closest to you (or finds one by search). Tap a stop to see every bus there, and tap a bus to see the same ring view for it.

The look is a dark dashboard with a ring around the countdown that closes as the bus gets near.

## Put it on your iPhone

1. In this repo, open Settings > Pages. Under "Build and deployment", set Source to "Deploy from a branch", Branch to `main` and folder `/ (root)`, then Save.
2. After a minute or two, open https://kweijie155.github.io/Bus-10-Tracker/ in Safari.
3. Tap Share > Add to Home Screen. It opens full screen like an app.

GitHub Pages only works on a private repo with GitHub Pro, Team or Enterprise. On a free account, make the repo public first (Settings > General > Danger Zone > Change visibility). Either way, anyone with the link can open the site.

## Data

Bus times come from LTA DataMall's Bus Arrival API, the same feed the SG Buses app uses, through [arrivelah](https://github.com/cheeaun/arrivelah), which needs no API key. Map tiles are from [OneMap](https://www.onemap.gov.sg/) © contributors, Singapore Land Authority. The list of bus stops is from [busrouter.sg](https://busrouter.sg/) (`stops.json`).

## Files

- `index.html`, `css/app.css`, `js/`: the app (plain HTML, CSS and JavaScript, no build step)
- `sw.js`: lets the app open without a connection
- `stops.json`: all Singapore bus stops, used by the Nearby tab
- `manifest.webmanifest`, `icon-180.png`, `icon-512.png`: the Home Screen name and icon (`icon.svg` is the drawing they come from)
