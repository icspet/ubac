# Screens to mock up

Status tells you how much you may invent. **Built** means the app already does it, so the mockup
has to match what is there. **Specced** means `specs/` decides the behaviour and the mockup only
settles the look. **Planned** means `PRODUCT.md` names it but nothing is written down yet, so the
mockup is the first draft and should say so.

## Frames

| Frame | Width × height | Notes |
|---|---|---|
| Web | 1440 × 900 | Matches the Playwright desktop project |
| App | 390 × 844 | Pixel 7 in the mobile project; safe-area insets visible |

Every screen gets both, dark first. Light theme for any screen that carries a data panel, since
that is where contrast breaks.

## Inventory

The canvas that holds them: https://claude.ai/artifact/JjoWKRGsKyiifEyHCwM3PH. Read it before
mocking up anything here again, so a second pass builds on the first instead of restarting it.

| # | Screen | Status | What it has to show |
|---|---|---|---|
| 1 | Map, zone overview | Built | Brand chip top left, zone switcher bottom centre, MapLibre zoom and attribution. Terrain pitched, no data layers. |
| 2 | Slope layer on, with legend | Specced (001) | Four classes painted (30–35, 35–40, 40–45, ≥45), legend with the four swatches, source "Mapterhorn" and the line "Slope is not avalanche danger." Nothing painted under 30°. |
| 3 | Point readout | Specced (001, US2) | On tap: elevation in m and slope in degrees, mono tabular, anchored to the tapped point. Dismissible. |
| 4 | Route or line detail | Planned | The line on terrain (4.5 px on an 8 px casing), elevation profile, vertical, aspect, the steepest section. |
| 5 | Conditions per slope | Planned (flagship) | Per slope: today's danger from the EAWS bulletin by problem type, expected snow quality, each with source and date, and a link to the official bulletin. |
| 6 | Landing page | Planned | One terrain hero, the tagline, what it does, who it is for. No card grid, no pricing table yet. |
| 7 | Offline area | Planned (app) | Pick an area, size in MB, progress, what works offline and what does not. |
| 8 | Top row with compass and search | Specced (002, US2 and US3) | Brand and Slope left, a 48 px round compass at the top centre (N, E, S and W upright and fixed, only the needle turns with the bearing), search on the right: a 360 px field with the "/" hint on web, a 48 px button on the app that opens full width. On the app the compass sits centred under the row, and the open search covers the brand and Slope. |
| 9 | Search result list | Specced (002, US2) | Grows from the field, up to 6 rows of name, type and country, the first row selected, the matched words in bold, "Search by Photon, © OpenStreetMap contributors" at the foot. On the app it stops above the keyboard, at most 60 % of the height. |
| 10 | Search, no results and no service | Specced (002, US2) | "No places found", and "Search is unavailable right now" with the map still usable. No warm colour on either. |
| 11 | Peak label | Specced (002, US1) | Triangle on the summit, the name under it, then the height in mono ("3143 m"), both in neu on a nit halo, checked over bright snow and over dark rock at actual size and at x2. |

Screens 1 to 7 are mocked up in nine artboards: the four map screens and the route at 1440, three
app screens at 390, and the landing page as a fluid page. Screens 8 to 11 (spec 002, task T001)
are boards 17 to 25 in the row "002 Orientation", five at 1440 and four at 390, over a frame of
the running app at the Pyrenees view. What each row settled, and what it left open, is written on
the canvas as notes rather than repeated here.

## Zones

The camera positions in `packages/map-engine/src/camera.ts` are the showcase views, so mock up
these and not somewhere invented:

| Zone | Centre | Zoom | Pitch | Bearing |
|---|---|---|---|---|
| Europe | 9.50 E, 46.20 N | 5.2 | 0 | 0 |
| Pyrenees | 1.55 E, 42.62 N | 11.6 | 62 | −18 |
| Chamonix | 6.87 E, 45.88 N | 11.8 | 64 | 160 |

## Numbers in a mockup

Elevation, slope and danger figures carry authority the mockup has not earned. Either take them
from the running app, or pick values that are obviously in range for the zone and keep them
consistent across artboards. Never show an avalanche danger level as if it came from a bulletin
that was not read: in a mockup, date the panel and say in the artboard label that the figures are
placeholders.

Units always visible. Elevation in m, slope in degrees, vertical in m, distance in km.
