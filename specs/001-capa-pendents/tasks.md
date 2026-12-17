---
description: "Tasks for 001-capa-pendents"
---

# Tasks: Mapa 3D d'Europa amb capa de pendents

**Input**: `specs/001-capa-pendents/` (spec.md, plan.md)

Format: `[ID] [P?] [Story] Description`. `[P]` = can run in parallel with the previous task.
Each task is one GitHub issue and one PR.

## Phase 1: Setup

- [x] T001 Walking skeleton: 3D terrain of Europe from Mapterhorn PMTiles with brand hillshade, zone switcher, CI (`apps/web`, `packages/map-engine`)

## Phase 2: Foundational

- [x] T002 [P] Pure slope maths: Terrarium decoding, metres per pixel by latitude and zoom, Horn slope in degrees over a grid, with unit tests (`packages/map-engine/src/slope/terrarium.ts`, `slope.ts`)
- [x] T003 [P] Slope classes and colours: degrees to class (<30, 30–35, 35–40, 40–45, ≥45) to RGBA from `risc` tokens, with unit tests (`packages/map-engine/src/slope/classify.ts`)
- [x] T004 Slope tile protocol `ubac-slope://` that reads the DEM tile from PMTiles, computes and returns a PNG; unit test with a fixture tile (`packages/map-engine/src/slope/protocol.ts`)

## Phase 3: User Story 1 - Veure on el terreny passa de 30° (P1) MVP

- [x] T005 [US1] Slope raster source and layer in the style, drawn over the 3D terrain, hidden by default; e2e test that tiles load without console errors (`packages/map-engine/src/layers/slope-layer.ts`, `apps/web/e2e/slope.spec.ts`)
- [x] T006 [US1] "Slope" layer toggle with legend (four classes, mono figures, source and "Slope is not avalanche danger."), state saved in localStorage; e2e and visual baseline (`apps/web/src/ui/LayerToggle.tsx`, `SlopeLegend.tsx`)

## Phase 4: User Story 2 - Llegir el pendent i l'altitud d'un punt (P2)

- [x] T007 [US2] Point readout: on tap or hover show elevation (m) and slope (°) in a small card with mono figures, "No data" when missing; e2e test (`apps/web/src/ui/PointReadout.tsx`)

## Phase 5: Polish

- [x] T008 Measure slope time per tile in the perf test; move the computation into a Web Worker if it exceeds 4 ms on the main thread (`packages/map-engine/src/slope/worker.ts`)
- [x] T009 No visible seams in the slope layer at tile borders, using neighbouring tiles or a buffer (`packages/map-engine/src/slope/protocol.ts`)
- [ ] T010 Check slope against official maps at 5 Pyrenees control points (ICGC) and record results in `specs/001-capa-pendents/validation.md`

## Phase 6: High-resolution slope (decisions of 2026-12-17, see spec.md)

- [ ] T011 Decide the maximum compute zoom (z13 or z14, constant or per region): measure Ubac slope at z12 to z15 against a reference of the same resolution and origin as the tile data, with points not chosen by reference class, and record the decision and the numbers in `specs/001-capa-pendents/validation.md` (`apps/web/validation/hires.validation.ts`)
- [ ] T012 DEM tile routing: from map zoom 13, read the regional `6-X-Y.pmtiles` archive from Mapterhorn; fall back to `planet.pmtiles` (z12, overscaled) when the archive or tile is missing; unit tests with fixture archives and a 404 (`packages/map-engine/src/slope/dem-source.ts`)
- [ ] T013 [US1] Slope protocol, slope layer and point readout use `dem-source` and the compute zoom from T011: layer `maxzoom` set to it, same 5 DEM tiles per slope tile; e2e that tiles load without console errors at z13 and z14 (`packages/map-engine/src/slope/protocol.ts`, `point.ts`, `layers/slope-layer.ts`)
- [ ] T014 [US1] Zoomed out, paint the steepest class in each output pixel without downsampling the DEM; measure and cap DEM tiles per slope tile, and set the layer `minzoom` from that cap (likely 11 to 12): below it the layer is hidden and never shows a smoothed slope; unit tests against a synthetic steep line and the `minzoom` (`packages/map-engine/src/slope/reduce.ts`, `core.ts`)
- [ ] T015 [US1] Source and resolution for a view: confirm the Mapterhorn coverage tile URL, read the finest `source` at the view centre, join it with `attribution.json`, return name, resolution, producer and licence; unit tests with a fixture tile (`packages/map-engine/src/coverage.ts`)
- [ ] T016 [US1] Legend and attribution: show "Zoom in to see slope" below the minimum zoom; show the source and resolution of the current view, "Steepest class in each pixel when zoomed out", the coarse-data warning and "Slope is not avalanche danger."; per-source credit in the map attribution; e2e and visual baseline (`apps/web/src/ui/SlopeLegend.tsx`, `packages/map-engine/src/sources.ts`)
- [ ] T017 Re-run SC-002 on the high-resolution data with the T011 zoom, with more points not chosen by the reference, and record the result in `specs/001-capa-pendents/validation.md`; closes T010 (#9) only if it passes (`apps/web/validation/slope-icgc.validation.ts`)
- [ ] T018 Measure the cost of high resolution: first read of a regional archive, tiles per screen, slope tiles on a mid-range phone, main-thread time; keep under 4 ms and say how any budget changes (`apps/web/e2e/perf.spec.ts`)
- [ ] T019 [DEFERRED] Own Catalan tiles from the ICGC LiDAR 5 m model (Terrarium WebP, z13 and z14, PMTiles on Cloudflare R2) and route Catalonia to them. Only if https://github.com/mapterhorn/mapterhorn/issues/395 has not moved a few weeks after 2026-12-17; re-run T017 afterwards (`packages/map-engine/src/slope/dem-source.ts`, `scripts/catalonia-tiles/`)

## Dependencies

- T002 and T003 have no dependencies. T004 needs T002 and T003.
- T005 needs T004. T006 needs T005. T007 needs T002.
- T008 and T009 need T005. T010 needs T006.
- T011 has no dependencies and comes first. Every other task of phase 6 depends on it.
- T012 needs T011. T015 needs T011. T013 needs T011 and T012. T014 needs T011 and T012.
- T016 needs T014 and T015. T018 needs T013 and T014.
- T017 needs T013 and T016, and reopens T010: #9 closes only when SC-002 passes.
- T019 is deferred: it needs T011 and T012, and starts only if mapterhorn#395 does not move.
