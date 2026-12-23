---
name: ubac-safety
description: Checklist for anything in Ubac that shows or describes avalanche risk, slope, snow or terrain hazards (layers, legends, colours, routes, copy, marketing). Use before building one and again before opening its PR.
---

People will choose where to ski with this map. The worst failure is a slope that looks gentler than it
is, or missing data that looks like flat ground (constitution I).

## The data

- Where data is coarse, reduced or interpolated, which way does it err? Measure how much of the ground
  now shown at 45° or more would be shown in a lower class, and put the number in the PR.
- From far away, each pixel keeps the steepest class under it. Never average.
- No data, still loading, failed and under 30° are four different things. Each needs its own state on
  screen; only the last one may leave the ground unpainted with no message.
- The point readout and the colour under it come from the same data and agree at 30, 35, 40 and 45°.

## The colours

- Steeper must look stronger. On our dark map a dark colour fades into the background, so a dark violet
  makes the steepest ground look the least marked.
- No green, and nothing that reads as permission.
- With transparency, check the four classes again over both dark and light terrain.

## On screen

- Source and date of the data, and "estimate" where it is one.
- A link to the official bulletin.
- "Slope is not avalanche danger." stays on screen. With slope data in view, "Short steep faces can read
  flatter than they are." is behind the "i" beside the title (spec 001, FR-012; card #241).
- Never "safe", "segur", "recommended", "easy" or "good conditions", nor a tick or a thumbs-up. A route
  drawn on the map says who made it and when, not that it can be skied.

## Before the PR

- Try a point outside the data, a failed tile and a zoom out of range.
- The review is done by Opus. Say in the PR which of these checks you ran and which you did not.
- If a change makes any steep ground read lower, ask Alex first, with the measurement.
