---
version: 2
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Bus 10 live: arrivals screen

Scope: the whole app, one screen (index.html). Mode: operate. Audience and job: one commuter checking when bus 10 reaches Opp Tg Katong Girls' Sch, at home while getting ready and at the stop. Confirmed: the next-bus countdown is the one-second answer; keep the map, the approach line for buses 1 to 3, and crowding and deck info; the walk-time Leave helper was not kept. Constraints: static files on GitHub Pages, no build step, live feed every 15 s, never show old data as live.

## Direction contract

THESIS: A calm night dashboard in the style of the Oura ring app, chosen by the owner in Dec 2026 to replace "Katong tiles". The answer is a number inside a ring, nothing shouts.

OWN-WORLD: Near-black #0A0C10 with a soft blue glow at the top, cards #11141B-#161A23 with hairline borders and 22 px corners. Large rounded tabular numerals (SF Pro Rounded, weight 500, readable outdoors). Bus 1 blue #8EA6FF, bus 2 mint #5FD3B3, bus 3 pink #F29DB8, used for the ring, approach dots, card badges and map pins. Status green #5FD38F, amber #E9B75F, red #F27A7D. Map: OneMap "Night" tiles. No tile motif.

STORY: The visitor opens it, reads the countdown inside the ring, sees how close the ring is to closing, sees buses 1 to 3 as glowing dots on the "On the way" line, how full each is, and checks the map if a bus looks stuck. They see at once whether the data is live, old (grey) or offline (red).

FIRST VIEWPORT: Header with the "10" plate, stop name, direction and refresh. Centred status pill. The ring (about 72vw, max 272 px) with "Next bus in" and the countdown; chips for load, deck and tracking below it; then the arrival time and distance.

OTHER VIEWS (Dec 2026): a bottom tab bar (Bus 10, Nearby) in frosted near-black. Nearby is a search field, saved stops as cards and the closest stops as one grouped list with hairlines (name, road and code, distance and walk time). A stop is a list of service cards: the number in the same plate style as the header, "To <terminus>", the next time large in rounded numerals with "min", later times small, load pips in green/amber/red. Tapping a service opens the ring view for it, with a back chevron. Headers stick to the top with a blurred backing once scrolled; no visible scroll bar. Screens slide in and out (View Transitions), and fade between tabs. Saved stop cards carry small live-time chips (service plate + minutes). The route view (`#bus/10`) is a list of stops on a thin vertical line, the closest stop a filled mint dot. The timetable sits as one quiet line with a clock icon under the cards; "Last bus" is amber, "Not running" empties the ring and puts the first bus time under it.

SIGNATURE: The ring closes as bus 1 comes within 30 minutes: a comet, bright at the bus and dim behind it, a tick for each minute, a glow that grows as it nears. A closed ring sending out slow waves means "Now". Cards 2 and 3 carry the same ring, small.

MOTION (Dec 2026, at the owner's request): each move tells what happened and plays once. The ring draws in, changed digits roll like the iPhone timer, the next bus visibly takes the place of the one that left, the bus number flies between a row and the header, pins glide, the light over the tabs slides. The time is readable from the first frame and nothing waits for motion. One curve (.16,1,.3,1), 0.16 s for a press, about 0.3-0.45 s for things arriving, about 1 s only for the ring, the line and the map. Reduce Motion turns it all off.
