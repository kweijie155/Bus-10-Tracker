# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One commuter in Singapore who takes bus 10 to work from the stop Opp Tg Katong Girls' Sch (stop 82071, towards Kent Ridge). They check it at home while getting ready, and again while waiting at the stop. It is added to the iPhone Home Screen and opened like an app.

## Product Purpose

Show, in a one-second glance, how long until the next bus 10 reaches this stop, plus the two buses after it, so the commuter can time leaving home and know the bus is close. Success is never missing the bus and never waiting longer than needed. A Home Screen widget exists separately; this app exists because the widget refreshes only every few minutes and bus times shift.

## Positioning

It opens straight to the answer for one route at one stop: bus 10 at 82071. Since Dec 2026 a second tab, Nearby, finds the stops closest to the user (or by search) and shows every bus at a chosen stop, with the same ring view for any bus, like the SG Buses app. Stops can be saved on the phone; there is no account. It refreshes every 15 seconds while open, where a widget cannot.

## Operating Context

Morning routine indoors at home, then outdoors at a roadside bus stop in Singapore daylight. Usually a quick glance, sometimes left open on screen while waiting. Opened from the iPhone Home Screen as a web app.

## Capabilities and Constraints

- Data: LTA DataMall Bus Arrival feed via the keyless arrivelah proxy (arrivelah2.busrouter.sg/?id=82071), polled every 15 s while visible. Each bus has an estimated arrival time, load (seats available, standing available, limited standing), deck type (single, double, bendy), wheelchair access, GPS position and whether it is GPS-tracked or only scheduled. Up to three upcoming buses.
- Confirmed must-keep: next-bus countdown as the main answer; the two buses after it; map of the buses; the approach line showing buses 1, 2 and 3 heading to the stop; crowding and deck info.
- The walk-time "Leave in" helper was not kept by the user.
- Static HTML, CSS and native JS modules, hosted on GitHub Pages from the Bus-10-Tracker repo. No build step, no keys.
- Times shown in Singapore time. The app must say plainly when the feed is offline or data is old.

## Evidence on Hand

Live feed only. No photos or brand assets. Bus 10 is run by Go-Ahead Singapore; all Singapore public buses wear LTA's green livery.

## Product Principles

- The next-bus countdown is the answer; everything else supports it.
- Never show old data as live.
- Bus 10 at the home stop is always the first tab and opens with no setup.
- Other stops are one tab away, never in the way of the home answer.
