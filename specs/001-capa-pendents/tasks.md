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

- [x] T011 [US1] Decide the compute zoom Zc (z13 or z14, constant or per region): measure Ubac slope at z12 to z15 against a reference of the same resolution and origin as the tile data, with at least 40 points not chosen by reference class, and record the decision and the numbers in `specs/001-capa-pendents/validation.md` (`apps/web/validation/zc.validation.ts`)
- [x] T012 [US1] DEM tile routing: from map zoom 13, read the regional `6-X-Y.pmtiles` archive from Mapterhorn; fall back to `planet.pmtiles` (z12, overscaled) when the archive or tile is missing; unit tests with fixture archives and a 404 (`packages/map-engine/src/slope/dem-source.ts`)
- [ ] T013 [US1] Slope protocol, slope layer and point readout use `dem-source` and Zc from T011: layer `maxzoom` set to Zc, `DEM_MAX_ZOOM` replaced, same 5 DEM tiles per slope tile; Zc = z13 (decided in T011); e2e that tiles load without console errors at z13 and, overscaled, at z14; constitution V for the overscaled fallback of T012: move the overscale into the worker or `core.ts`, working on decoded elevations with no RGBA to PNG to RGBA round trip, add a small LRU for decoded parent tiles, use one `planet.pmtiles` instance shared with `protocol.ts`, and measure main-thread time in an area without a regional archive in `perf.spec.ts` (the overscale loop alone takes 9 to 17 ms per tile in node, against the 4 ms budget) (`packages/map-engine/src/slope/protocol.ts`, `point.ts`, `layers/slope-layer.ts`, `sources.ts`) **Pending restructure after T014 (option B).**
- [x] T014 Measure and decide the minimum zoom Zmin and the cap on child DEM tiles per slope tile (provisional 16; with Zc = z13 a view at z12, z11 and z10 needs 4, 16 and 64): download size, decode and Horn time on desktop and on a mid-range phone, first read of a regional archive; record numbers and decision in `specs/001-capa-pendents/validation.md`. Alex confirms Zmin (`apps/web/validation/hires.validation.ts`, `apps/web/e2e/perf.spec.ts`). Decidit (2026-12-18): opció B, pendent precomputat fora de línia; Zmin i el màxim de tessel·les filles queden superats i es tornaran a especificar. T013, T015 i T021 queden pendents de reestructuració.
- [ ] T015 [US1] Between Zmin and Zc, paint the steepest class in each output pixel without downsampling the DEM, passing the child tiles to the worker; below Zmin hide the layer (`minzoom`) and never show a smoothed slope; update the `minzoom` test; unit tests against a synthetic steep line (`packages/map-engine/src/slope/reduce.ts`, `core.ts`, `pool.ts`, `worker.ts`, `layers/slope-layer.ts`, `layers/slope-layer.test.ts`) **Pending restructure after T014 (option B).**
- [ ] T016 [US1] Source and resolution at the view centre: confirm the Mapterhorn coverage tile URL, read the finest `source`, join it with `attribution.json`, return name, resolution, producer and licence; "Source unknown" if either fails, never blocking the layer; unit tests with a fixture tile (`packages/map-engine/src/coverage.ts`)
- [ ] T017 [US1] Legend and attribution: "Zoom in to see slope" below Zmin; source and resolution of the view; "Steepest class in each pixel when zoomed out, so steep ground can look larger." (second part to be validated by Alex); the coarse-data warning; "Slope is not avalanche danger."; per-source credit in the map attribution; e2e and visual baseline (`apps/web/src/ui/SlopeLegend.tsx`, `packages/map-engine/src/sources.ts`)
- [ ] T018 Re-run SC-002 on the high-resolution data with Zc from T011 and at least 40 extra points not chosen by the reference; record the result in `specs/001-capa-pendents/validation.md`; closes T010 (#9) only if it passes (`apps/web/validation/slope-icgc.validation.ts`)
- [ ] T019 Measure the shipped cost of high resolution: tiles per screen, main-thread time under 4 ms, mobile, bundle; say how any budget changes (`apps/web/e2e/perf.spec.ts`)
- [ ] T020 [DEFERRED] Own Catalan tiles from the ICGC LiDAR 5 m model (Terrarium WebP, z13 and z14, PMTiles on Cloudflare R2) and route Catalonia to them. Only if https://github.com/mapterhorn/mapterhorn/issues/395 has not moved a few weeks after 2026-12-17; re-run T018 afterwards (`packages/map-engine/src/slope/dem-source.ts`, `scripts/catalonia-tiles/`)
- [ ] T021 [US1] Map minimum zoom: set `minZoom` (about 5, confirmed by T014) in the map options so the user cannot zoom out to the globe; a deep link or saved view below it clamps; e2e test that zooming out stops at the minimum and that `#map=2/0/0` clamps (`apps/web/src/map/MapView.tsx`, `apps/web/e2e/shell.spec.ts`) **Pending restructure after T014 (option B).**

## Dependencies

- T002 and T003 have no dependencies. T004 needs T002 and T003.
- T005 needs T004. T006 needs T005. T007 needs T002.
- T008 and T009 need T005. T010 needs T006.
- T011, T012 and T016 have no dependencies and can run in parallel.
- T013 needs T011 and T012. T014 needs T011 and T012.
- T015 needs T013 (same files) and T014. T017 needs T015 and T016.
- T018 needs T013 and reopens T010: #9 closes only when SC-002 passes. T019 needs T015.
- T020 is deferred: it needs T011 and T012, and starts only if mapterhorn#395 does not move.
- T021 needs T014 (it confirms the exact `minZoom`); it does not touch the slope code.
