---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Bus 10 live: arrivals screen

Scope: the whole app, one screen (index.html). Mode: operate. Audience and job: one commuter checking when bus 10 reaches Opp Tg Katong Girls' Sch, at home while getting ready and at the stop. Confirmed in the ask round: the next-bus countdown is the one-second answer; keep the map, the approach line for buses 1 to 3, and crowding and deck info; the walk-time Leave helper was not kept. Constraints: single static file on GitHub Pages, live feed every 15 s, never show old data as live.

## Direction contract

THESIS: The screen belongs to Katong, the stop's own neighbourhood, not to a generic transit app. It refuses the category default of a grey list with one blue accent, and the incumbent amber LED board.

OWN-WORLD: Peranakan glazed tile and shophouse colour. Cobalt #1D3F8F carries the shell and the countdown, jade #13795B and rose #C23B63 name buses 2 and 3, on a cool glazed white ground #F2F5FA with grout lines #D7DFEC. One authored four-petal tile motif, used only as the header's tile edge and faintly inside empty approach tiles. System sans, heavy tabular numerals.

STORY: The visitor opens it, reads the cobalt countdown, sees where buses 1 to 3 sit on the tile strip and how full each is, and checks the map if a bus looks stuck. They see at once whether the data is live, old or offline.

FIRST VIEWPORT: Full-bleed cobalt header with the white 10 plate, stop name, direction and refresh, then a strip of tile motif. Status line, then the countdown at about 28vw in cobalt with load, deck and tracking chips and the arrival clock time. Below it, the signature move: the approach line laid as a row of 15 square tiles from Now to the span's end, each bus a filled tile in its colour with its number. Then two cards for the buses after next, then the map.

FORM: Own grounded list position 3 of 7 (Katong Peranakan tiles and shophouses), seed:6f6abffd2f7c637d (degraded roll, no challengers).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
