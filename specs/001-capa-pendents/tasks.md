---
description: "Tasks for 001-capa-pendents"
---

# Tasks: Mapa 3D d'Europa amb capa de pendents

**Input**: `specs/001-capa-pendents/` (spec.md, plan.md)

Phase 6 was re-planned on 2026-12-18 (option B, all slope precomputed offline, `spec.md` decisions 9 to 11). Superseded tasks stay in the list, marked, so the history is readable; the new tasks are in Phase 7.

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

- [x] T008 (the Web Worker it added is removed by T033) Measure slope time per tile in the perf test; move the computation into a Web Worker if it exceeds 4 ms on the main thread (`packages/map-engine/src/slope/worker.ts`)
- [x] T009 (its neighbour padding now lives in the offline build, T022) No visible seams in the slope layer at tile borders, using neighbouring tiles or a buffer (`packages/map-engine/src/slope/protocol.ts`)
- [ ] T010 Check slope against official maps at 5 Pyrenees control points (ICGC) and record results in `specs/001-capa-pendents/validation.md`

## Phase 6: High-resolution slope (decisions of 2026-12-17, see spec.md; restructured on 2026-12-18)

- [x] T011 [US1] Decide the compute zoom Zc (z13 or z14, constant or per region): measure Ubac slope at z12 to z15 against a reference of the same resolution and origin as the tile data, with at least 40 points not chosen by reference class, and record the decision and the numbers in `specs/001-capa-pendents/validation.md` (`apps/web/validation/zc.validation.ts`)
- [x] T012 [US1] DEM tile routing: from map zoom 13, read the regional `6-X-Y.pmtiles` archive from Mapterhorn; fall back to `planet.pmtiles` (z12, overscaled) when the archive or tile is missing; unit tests with fixture archives and a 404 (`packages/map-engine/src/slope/dem-source.ts`)
- [ ] T013 [US1] **SUPERSEDED 2026-12-18 (kept as `[ ]`: backlog-sync parses only `- [ ]` lines and skips ticked ones, so another marker could break it; the issue is closed, not done) (option B) by T029, T030 and T032; close #40 without doing it.** Slope protocol, slope layer and point readout use `dem-source` and Zc from T011: layer `maxzoom` set to Zc, `DEM_MAX_ZOOM` replaced, same 5 DEM tiles per slope tile; Zc = z13 (decided in T011); e2e that tiles load without console errors at z13 and, overscaled, at z14; constitution V for the overscaled fallback of T012: move the overscale into the worker or `core.ts`, working on decoded elevations with no RGBA to PNG to RGBA round trip, add a small LRU for decoded parent tiles, use one `planet.pmtiles` instance shared with `protocol.ts`, and measure main-thread time in an area without a regional archive in `perf.spec.ts` (the overscale loop alone takes 9 to 17 ms per tile in node, against the 4 ms budget) (`packages/map-engine/src/slope/protocol.ts`, `point.ts`, `layers/slope-layer.ts`, `sources.ts`) The client no longer computes slope for the layer. Its readout part moves to T032; its overscale-review items only matter now for the readout (T032) and the build (T025).
- [x] T014 Measure and decide the minimum zoom Zmin and the cap on child DEM tiles per slope tile (provisional 16; with Zc = z13 a view at z12, z11 and z10 needs 4, 16 and 64): download size, decode and Horn time on desktop and on a mid-range phone, first read of a regional archive; record numbers and decision in `specs/001-capa-pendents/validation.md`. Alex confirms Zmin (`apps/web/validation/hires.validation.ts`, `apps/web/e2e/perf.spec.ts`). Decidit (2026-12-18): opció B, pendent precomputat fora de línia; Zmin i el màxim de tessel·les filles queden superats. Zmin i la piràmide es fixen a T026; T013 i T015 queden superades; T021 es manté.
- [ ] T015 [US1] **SUPERSEDED 2026-12-18 (option B) by T024 (pyramid reduce in the build) and T029 (layer `minzoom`); close #42 without doing it.** Between Zmin and Zc, paint the steepest class in each output pixel without downsampling the DEM, passing the child tiles to the worker; below Zmin hide the layer (`minzoom`) and never show a smoothed slope; update the `minzoom` test; unit tests against a synthetic steep line (`packages/map-engine/src/slope/reduce.ts`, `core.ts`, `pool.ts`, `worker.ts`, `layers/slope-layer.ts`, `layers/slope-layer.test.ts`) The steepest-class rule is kept, now offline.
- [ ] T016 [US1] Source and resolution at the view centre: confirm the Mapterhorn coverage tile URL, read the finest `source`, join it with `attribution.json`, return name, resolution, producer and licence; "Source unknown" if either fails, never blocking the layer; unit tests with a fixture tile (`packages/map-engine/src/coverage.ts`)
- [ ] T017 [US1] Legend and attribution (edited 2026-12-18: also "No slope data here yet", Zmin from T026, blocked by T016, T026, T030, T031): "Zoom in to see slope" below Zmin; source and resolution of the view; "Steepest class in each pixel when zoomed out, so steep ground can look larger." (second part to be validated by Alex); the coarse-data warning; "Slope is not avalanche danger."; per-source credit in the map attribution; e2e and visual baseline (`apps/web/src/ui/SlopeLegend.tsx`, `packages/map-engine/src/sources.ts`)
- [ ] T018 Re-run SC-002 on the precomputed class tiles (z13 built by T025 over the Pyrenees) with Zc from T011 and at least 40 extra points not chosen by the reference; record the result in `specs/001-capa-pendents/validation.md`; closes T010 (#9) only if it passes (`apps/web/validation/slope-icgc.validation.ts`)
- [ ] T019 Measure the shipped cost of the precomputed layer (SC-001, SC-006): requests and bytes per screen, main-thread palette time under 4 ms and image decode as T014 measured it (`createImageBitmap`; GPU upload reported apart), mobile emulation, bundle before and after T033; say how any budget changes (`apps/web/e2e/perf.spec.ts`)
- [ ] T020 [DEFERRED] Catalonia as one more source of the offline build (edited 2026-12-18): read the ICGC LiDAR 5 m GeoTIFF, resample to the z13 grid, reuse `class-tile.ts`, and also write the Catalan Terrarium z13 DEM tiles so the readout reads the same DEM (`dem-source` routes Catalonia to them). Only if https://github.com/mapterhorn/mapterhorn/issues/395 has not moved a few weeks after 2026-12-17; re-run T018 afterwards (`packages/slope-build/src/sources/icgc.ts`, `packages/map-engine/src/slope/dem-source.ts`)
- [ ] T021 [US1] Map minimum zoom: set `minZoom` 5 (confirmed by Alex on 2026-12-17; no longer depends on T014; confirmed by Alex on 2026-12-17) in the map options so the user cannot zoom out to the globe; a deep link or saved view below it clamps; e2e test that zooming out stops at the minimum and that `#map=2/0/0` clamps (`apps/web/src/map/MapView.tsx`, `apps/web/e2e/shell.spec.ts`) Independent of Zmin and of the pyramid.

## Phase 7: Precomputed slope (option B, 2026-12-18)

- [ ] T022 [US1] Offline class tile core: DEM tile plus its 4 side neighbours to a class array (`padElevation`, `slopeDegreesPadded`, `slopeClass`, no copy of the maths), a 4-bit palette PNG writer and reader with `node:zlib`, a node `decodeImage` for Mapterhorn WebP and an RGBA PNG `encodePng` (both are what `dem-source` asks for in the planet z12 overscale fallback; justify the dependency: `sharp` as a devDependency of `slope-build` only, alternative wasm `@jsquash/webp`, choose by timing one tile); new pure subpath export `@ubac/map-engine/slope` that must not import `../sources` (it pulls MapLibre); unit tests on synthetic planes and ridges including values exactly at 30, 35, 40 and 45 degrees, and the PNG round trip (`packages/slope-build/src/class-tile.ts`, `png.ts`, `packages/map-engine/src/slope/index.ts`, `packages/map-engine/package.json`)
- [ ] T023 [P] Minimal PMTiles v3 writer: header, root and leaf directories, tile data with deduplication of identical tiles, deterministic bytes, metadata JSON; unit tests that read the result back with `pmtiles` (`packages/slope-build/src/pmtiles-writer.ts`)
- [ ] T024 [US1] Pyramid reduce: a parent class tile is the steepest class of each 2x2 of its four children, from z12 down to the base zoom Zp (z8 proposed); a parent tile is absent only when all four children are absent, otherwise an absent child contributes class 0 (tested on the output bytes); unit tests against a synthetic steep line, an all-flat block, a block with one absent child and a block with four (`packages/slope-build/src/reduce.ts`)
- [ ] T025 [US1] Build script `pnpm slope:build --region pyrenees|alps [--force]`: download each regional `6-X-Y.pmtiles` whole to a cache under `UBAC_SLOPE_DIR` with conditional requests (ETag), build z13 class tiles (T022), the pyramid (T024), write `slope-6-X-Y.pmtiles` (T023) with attribution metadata and a manifest (source ETags, code and threshold hash, bbox, date, node version; pin node in `.nvmrc`, same node gives identical bytes), skip unchanged regions, write to a temp file and rename, fail on any network, read or format error (no flat tile for a failed one), `dem-source` for the 404 fallback; unit tests without network; run it on the Pyrenees and then the Alps and record sizes and times in `validation.md` (`packages/slope-build/src/regions.ts`, `manifest.ts`, `dem-reader.ts`, `cli.ts`, `package.json`, `README.md`)
- [ ] T026 [US1] Measure and decide Zmin and the pyramid base Zp on real tiles: overpaint per class and per level z8 to z12 against the z13 area, archive size per level, on a Pyrenees and an Alps block; record in `validation.md`; Alex confirms Zmin (provisional 10; Zp 8). Fix the constants for T029 and T017 (`apps/web/validation/zmin-pyramid.validation.ts`, `validation.md`)
- [ ] T027 Fixture archive: a committed `slope-6-X-Y.pmtiles` under 500 KB and about ten tiles (one z13 tile, its parents to Zp, one all-flat tile), made by `pnpm slope:fixture` from the build; unit test that fails above the size limit; README with the command and the source version (`apps/web/e2e/fixtures/slope/`, `packages/slope-build/src/fixture.ts`, `package.json`)
- [ ] T028 [P] Dev serving: a Vite plugin that serves `UBAC_SLOPE_DIR` at `/slope-data/` with Range requests in `pnpm dev` and `pnpm preview`, and `VITE_SLOPE_BASE_URL`; 404 for a missing archive; unit test for the Range parser and an e2e that a range request returns 206; e2e config points it at the fixture folder; document the variable in `README.md` (`apps/web/vite-plugin-slope-data.ts`, `apps/web/vite.config.ts`, `apps/web/playwright.config.ts`, `README.md`)
- [ ] T029 [US1] Client source that reads class tiles: `ubac-slope://z/x/y` opens `slope-6-X-Y.pmtiles` from the base URL (one `PMTiles` instance per archive), returns the tile bytes, a transparent tile and a "no data" signal for a 404 or a missing tile, rejects on network errors so MapLibre retries; source `minzoom` Zp and `maxzoom` 13, layer `minzoom` Zmin (from T026, provisional 10); update `slope-layer.test.ts`; e2e on the fixture that tiles load with no console errors (`packages/map-engine/src/slope/class-source.ts`, `protocols.ts`, `layers/slope-layer.ts`, `layers/slope-layer.test.ts`, `apps/web/e2e/slope.spec.ts`)
- [ ] T030 [US1] Colouring on the client: swap the `PLTE` and `tRNS` chunks of the class PNG for the `risc` token colours (CRC included) without decoding pixels; unit test that class 1 to 4 and the transparent index get the token colours, and an e2e visual baseline on the fixture; decide `raster-resampling` (`nearest` or default linear) with the visual baseline at z14 to z16; count the hand-written CRC32 in the bundle budget; fall back to decode and recolour only if the swap fails in a browser (`packages/map-engine/src/slope/palette.ts`, `class-source.ts`, `apps/web/e2e/__screenshots__/`)
- [ ] T031 [US1] Coverage message: the view centre is outside coverage when its region archive answers 404 or its tile is missing; coverage is checked at the view centre and the four corners and the message shows if any of the five is outside; the legend says "No slope data here yet", the layer paints nothing, no console errors; the text never implies flat or safe ground (constitution I); e2e with the fixture (inside), a view elsewhere (outside), a view straddling the edge (corner outside), and the existing all-flat fixture tile, which must NOT show the message (`packages/map-engine/src/slope/class-source.ts`, `apps/web/src/ui/SlopeLegend.tsx`, `apps/web/e2e/slope.spec.ts`)
- [ ] T032 [US2] Point readout parity: `point.ts` always reads one z13 DEM tile (with neighbour edges) through `dem-source`, `readoutZoom` becomes z13; the class of the shown degrees equals the class tile at the same pixel (SC-009 a to d); measure the main-thread cost of the overscaled fallback per tap and move it to a worker only if it passes 4 ms; keep the review items of #40 that still apply (no RGBA to PNG round trip, one shared planet instance) (`packages/map-engine/src/slope/point.ts`, `point.test.ts`, `apps/web/e2e/point-readout.spec.ts`)
- [ ] T033 Remove the client slope computation: delete the compute protocol, `pool.ts`, `worker.ts`, the compute part of `core.ts` (keep `tileCentreLatitude`, `neighbourTile` and the types the build and `dem-source` use) and their tests, `browser-image.ts` if unused, and the main-thread compute test in `perf.spec.ts`; check the bundle shrinks and `pnpm check` and e2e stay green (`packages/map-engine/src/slope/protocol.ts`, `pool.ts`, `worker.ts`, `core.ts`, `browser-image.ts`, `apps/web/e2e/perf.spec.ts`)
- [ ] T034 [DEFERRED] Host the archives on Cloudflare R2 (free tier, no egress cost, range requests) when we deploy: bucket, upload command for `UBAC_SLOPE_DIR`, CORS for the app origin and for `Range`, `VITE_SLOPE_BASE_URL` in the build, check the free tier against the real size, review the licence of every source before publishing derived tiles, and decide whether to put the app on Cloudflare Pages. Starts when Alex decides to deploy (`README.md`, `docs/adr/`, `.github/workflows/`)

## Dependencies

- T002 and T003 have no dependencies. T004 needs T002 and T003.
- T005 needs T004. T006 needs T005. T007 needs T002.
- T008 and T009 need T005. T010 needs T006.
- T011, T012 and T016 have no dependencies and can run in parallel.
- T013 and T015 are superseded (option B): nothing depends on them any more.
- T022 and T023 have no dependencies and can run in parallel (T011 and T012 are done). T024 needs T022.
- T025 needs T022, T023 and T024. T026 needs T025 (a built Pyrenees region) and Alex confirms Zmin. T027 needs T025.
- T028 has no dependencies. T021 has no dependencies. T016 has no dependencies.
- T029 needs T022 (class format), T027 (fixture for the e2e) and T028 (serving). T030 and T031 need T029.
- T032 needs T022 (shared maths) and T027 (fixture for the e2e parity).
- T033 needs T030, T031 and T032.
- T017 needs T016, T026, T030 and T031.
- T018 needs T025 and reopens T010: #9 closes only when SC-002 passes. T019 needs T030, T032 and T033 (it compares the bundle before and after T033).
- T020 is deferred: it needs T025 and T032, and starts only if mapterhorn#395 does not move.
- T034 is deferred until Alex decides to deploy: it needs T025 and T029.
