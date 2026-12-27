---
description: "Tasks for 002-orientacio"
---

# Tasks: Orientació (noms, bruixola i cercador)

**Input**: `specs/002-orientacio/` (spec.md, plan.md). Spec approved by Alex on 2026-12-18 with every proposal (`spec.md`, Decisions 1 to 9).

Format: `[ID] [P?] [Story] Description`. `[P]` = can run in parallel with the other `[P]` tasks of its phase (different files, no unfinished dependency). Each task is one GitHub issue and one PR. Every UI change ships a visual baseline (constitution II); pure logic goes in `packages/*` with unit tests written first (constitution IV).

## Phase 1: Setup

- [x] T001 Mockups of the new chrome with `/ubac-mockups` at 1440 and 390: top row with brand and slope toggle on the left, compass at the top centre (decision 5), search on the right (field on desktop, 48 px button on mobile that opens full width), the open result list, "No places found", "Search is unavailable right now", and a peak label (triangle, name, "3143 m" in mono, dark halo) over snow and over dark rock; Alex validates before T017 and T021 start; add the screens to the inventory (`.claude/skills/ubac-mockups/references/`)
- [x] T002 [P] Glyphs: generate PBF glyph ranges 0-255, 256-511 and 8192-8447 (General Punctuation: the curly apostrophe and the en dash of OSM names) for Atkinson Hyperlegible Next Regular, Bold and Italic and Atkinson Hyperlegible Mono Medium with the hosted `maplibre/font-maker` (it has no command line for Windows or npm), commit them with a README (source font version, OFL licence, how to regenerate), set `glyphs` in the base style; unit test that the style points at the committed folder and that every `text-font` used exists there (`apps/web/public/glyphs/`, `packages/map-engine/src/style.ts`)
- [x] T003 [P] Dev serving for the label archives: parametrise the T028 plugin with a URL prefix and an env variable and register it twice, `/slope-data/` with `UBAC_SLOPE_DIR` (unchanged behaviour) and `/basemap-data/` with `UBAC_BASEMAP_DIR`; add `VITE_BASEMAP_BASE_URL` (default `/basemap-data/`); extend the existing unit tests and the range e2e to the second prefix; point the e2e config at `apps/web/e2e/fixtures/basemap`; document the variable in `README.md` (`apps/web/vite-plugin-slope-data.ts`, `apps/web/vite.config.ts`, `apps/web/src/vite-env.d.ts`, `apps/web/playwright.config.ts`)

## Phase 2: Foundational (label data, blocks US1)

- [x] T004 Measure the custom layer first: write `ubac-muntanya.yml` (Planetiler YAML, every class of `plan.md` Recerca 1 with the provisional bands of FR-004, `point_label_grid` and `sort_key_descending` by elevation then prominence for peaks from z9 to z12, `polygon_point_on_surface` for glaciers and ski areas, no `piste:type=skitour`), a thin CLI `pnpm basemap:muntanya --region pyrenees` that runs Planetiler 0.11 (Java 25 or later; 0.11 does not run on 21) on a Geofabrik PBF clipped to the region polygon, and build the Pyrenees once. Record in `specs/002-orientacio/validation.md`: archive size in total and per zoom, features per class, share of peaks with `ele` and with `prominence`, build time and peak memory, and which PBF route works for the Pyrenees (`spain` plus `france` plus `andorra`, or one pass over `europe`); estimate the Alps from it. Stop and tell Alex if the Pyrenees archive passes 200 MB or a mobile screen at z12 passes 1 MB (SC-010) (`packages/basemap-build/`)
- [x] T005 [P] Basemap extract: `pnpm basemap:extract` runs `pmtiles extract` on a pinned Protomaps daily build with the multipolygon of all built regions (same boxes as `packages/slope-build/src/regions.ts`) and `--maxzoom=14`, writes `basemap.pmtiles` to `UBAC_BASEMAP_DIR` with a manifest (build date, sha256, size, tool versions), never hotlinks `build.protomaps.com` from the app; unit tests for the arguments, the polygon and the manifest, no network; record the real sizes next to the sampled ones in `plan.md` Recerca 4 (`packages/basemap-build/src/extract.ts`)
- [x] T006 [P] Pure label helpers: `zoom-bands.ts` (one source for the bands of FR-004 and the density thresholds of SC-003), `peak-label.ts` (parse `ele` to whole metres or nothing, format "3143 m", `text-field` with a mono section for the elevation, sort key by elevation, then prominence as a tie-breaker); unit tests, plus a test that the `min_zoom` values in `ubac-muntanya.yml` match `zoom-bands.ts` (plain line parse, no YAML dependency) (`packages/map-engine/src/labels/`)
- [x] T007 Fixture archives: committed `basemap.pmtiles` and `ubac-muntanya-pyrenees.pmtiles` (renamed by decision 18; it holds the Dufourspitze tile too, and the missing Alps file is the FR-011 case) cuts around Aneto and Pica d'Estats at z10 and z12 (and Dufourspitze at z10 for SC-004), each under 500 KB, made by `pnpm basemap:fixture` from the real archives; unit test that fails above the size limit; README with the command and the source versions (`apps/web/e2e/fixtures/basemap/`)

## Phase 3: User Story 1 - Saber on soc pels noms del terreny (P1) MVP

**Goal**: names on the map by zoom band, legible over 3D terrain, never cluttered.
**Independent test**: Pyrenees view (z11.6, pitch 62°) shows 10 or more peaks with name and elevation; at z9 only a few remain and they are the highest in view.

- [x] T008 [US1] Basemap layers: vector source for `basemap.pmtiles` from `VITE_BASEMAP_BASE_URL`; roads and forest tracks as thin neutral lines (tracks dashed), water, towns and villages by band; layer order of `plan.md` (above slope, below labels); attribution "© OpenStreetMap contributors" with the copyright link and "Protomaps" (FR-010); a missing archive leaves the map working with no console errors (FR-011); unit test that no paint colour is a `risc` token or a non-token value (SC-012); e2e on the fixture and a visual baseline (`packages/map-engine/src/labels/label-layers.ts`, `packages/map-engine/src/labels/sources.ts`, `apps/web/e2e/labels.spec.ts`)
- [x] T009 [US1] Peak labels from `ubac-muntanya`: triangle icon added with `map.addImage` from a small SVG, name in Next and elevation in Mono on the line below, `text-pitch-alignment` and `text-rotation-alignment` set to viewport, fixed top anchor, `symbol-sort-key` from T006, peaks from z9 only; e2e on the fixture for SC-004 (Aneto and Pica d'Estats with their elevation at z10, Dufourspitze "4634 m", no peak at z8; expected values read from the fixture) and labels horizontal at pitch 0°, 45° and 70° (SC-007); visual baseline (`packages/map-engine/src/labels/peak-label.ts`, `label-layers.ts`, `apps/web/e2e/labels.spec.ts`)
- [x] T010 [US1] Other mountain labels: passes and saddles, ranges, alp and locality names, hamlets, huts (alpine and wilderness), ski areas, and glacier names in Next Italic, each in its band; text says the name and type only, never "safe", "recommended" or open or closed (FR-008); e2e that each class appears only in its band on the fixture; visual baseline (`packages/map-engine/src/labels/label-layers.ts`)
- [x] T011 [P] [US1] Lifts, pistes and valleys: every `aerialway` kind as a thin neutral line with its name from z13, downhill and nordic pistes as thin neutral dotted lines with no difficulty colours and the name from z14 (FR-007, FR-022), no `piste:type=skitour`, valley names along the line from z11; unit test on the colours (SC-012); visual baseline (`packages/map-engine/src/labels/line-layers.ts`)
- [x] T012 [US1] Measure density and main-thread cost: in `perf.spec.ts`, a scripted 10 s orbit (90° of bearing, z11.6, pitch 62°, Pyrenees view, slope on) recording frame times and long tasks, with and without the label layers, on desktop and mobile emulation (CPU 4x) (SC-005); an e2e that counts rendered labels with `queryRenderedFeatures` at one fixed view per band at 1440 x 900 and 390 x 844 against the thresholds of `zoom-bands.ts` (SC-003); check whether labels hidden behind a ridge are drawn over it at pitch 70° in three fixed views (SC-007); reducing far-label density is decided in T013 (SC-007 fails: see `validation.md`); record numbers in `validation.md` (`apps/web/e2e/perf.spec.ts`, `apps/web/e2e/labels.spec.ts`)
- [x] T013 [US1] Tuning session with Alex in the running app on the real Pyrenees and Alps archives, at 1440 and 390: fix the band zooms and the density thresholds (decision 9), then write the final values into `zoom-bands.ts`, `ubac-muntanya.yml`, FR-004 and SC-003 in `spec.md`, and re-run T012's checks (`packages/map-engine/src/labels/zoom-bands.ts`, `specs/002-orientacio/spec.md`)
- [x] T014 [US1] Build both regions with the final schema: `ubac-muntanya-pyrenees.pmtiles`, `ubac-muntanya-alps.pmtiles` (the client reads one source per region, no merge needed) and `basemap.pmtiles`; record sizes, build times and the monthly cost in `plan.md` Recerca 4 and 5 (SC-011); add both archives to the upload list of 001's T034 (`packages/basemap-build/`, `specs/002-orientacio/plan.md`, `specs/001-capa-pendents/tasks.md`)

## Phase 4: User Story 2 - Anar a un lloc pel nom (P1)

**Goal**: a search box at the top that flies the camera to peaks, resorts, villages, huts and passes anywhere in Europe.
**Independent test**: with recorded responses, type "ordino arcalis", pick the first result, and the camera ends within 2 km of the resort, at z12 to z14 and pitch 45° or more.

- [x] T015 [P] [US2] Photon client, pure: request URL (Europe `bbox` -25,34,45,72, view centre rounded to 0.1°, `zoom`, `limit=10`, local names), response to `SearchResult` (name, type from `osm_key` and `osm_value` mapped to Peak, Ski area, Village, Town, Hut, Pass, Glacier, Valley or Place, country in English with `Intl.DisplayNames`, point, optional extent), light re-rank by type, keep 6; unit tests on recorded responses for the 12 queries of SC-002, no network (`packages/map-engine/src/geocode/photon.ts`, `packages/map-engine/src/geocode/fixtures/`)
- [x] T016 [P] [US2] Camera rule per result type, pure: zoom and pitch per type from FR-016, fit the extent with a zoom cap when there is one, keep the bearing, 2.4 s flight or a jump under `prefers-reduced-motion`; unit tests per type, including "Ordino-Arcalís" landing within 2 km of 42.627 N 1.491 E at z12 to z14 (`packages/map-engine/src/camera.ts`)
- [x] T017 [US2] Search box: WAI-ARIA 1.2 combobox, "/" focuses it, arrows, Enter, Escape closes then clears; 2 characters minimum, 250 ms after the last key, `AbortController` on the previous request, session memory cache, no request before the user types and no cookies (FR-018); list of up to 6 rows (name, type, country), "No places found", "Search is unavailable right now", "Search by Photon, © OpenStreetMap contributors"; layout from T001; e2e with Playwright route mocks (no live Photon in CI), axe check of the open list (SC-009), visual baselines at 1440 and 390 (`apps/web/src/ui/SearchBox.tsx`, `apps/web/src/app.css`, `apps/web/e2e/search.spec.ts`)
- [x] T018 [US2] Pick a result: fly with T016's rule, an accent marker at the point until the next search or Escape (never a warm colour), the URL hash updates; e2e for SC-001 with the recorded "ordino arcalis" response (first result, camera within 2 km, z12 to z14, pitch 45° or more) and for reduced motion (`apps/web/src/ui/SearchBox.tsx`, `apps/web/src/map/MapView.tsx`, `apps/web/e2e/search.spec.ts`)
- [x] T019 [US2] Nominatim fallback: when Photon fails or throttles, Enter sends one Nominatim request with the app's Referer, no suggestions while typing, results cached for the session (FR-019; the Nominatim policy forbids autocomplete and allows 1 request per second); unit tests on recorded responses and an e2e with Photon mocked as failing (`packages/map-engine/src/geocode/nominatim.ts`, `apps/web/src/ui/SearchBox.tsx`)
- [x] T020 [US2] Live check against public Photon, by hand: the 12 queries of SC-002 (11 or more in the top 3; "baqueira" did not return the resort in the top 3 on 2026-12-18, adjust the re-rank if needed) and the p75 time to suggestions on emulated 4G (SC-006); record results in `validation.md` (`specs/002-orientacio/validation.md`)

## Phase 5: User Story 3 - Saber cap a on miro (P2)

**Goal**: a clear compass at the top centre that shows north and restores it.
**Independent test**: rotate the map 135°, the N of the compass points to map north; a click restores bearing 0° and keeps the pitch.

- [x] T021 [P] [US3] Compass: remove the `NavigationControl` from `MapView.tsx` and add a 48 px round glass button at the top centre, centred under the top row at 390 (layout from T001), with N, E, S and W upright and fixed (N bold) and a needle whose north tip uses the `accent` token; on `rotate` it sets `transform: rotate(-bearing)` on the needle only, never on the letters, without a React render per frame; click, Enter or Space call `resetNorth()` (pitch kept), no animation under `prefers-reduced-motion`; accessible name "Reset bearing to north, bearing 135°"; pure helper for the rotation and the label with unit tests; e2e for SC-008 (needle rotation within 1°, letters at 0°, back to 0° in 1 s or less, pitch unchanged, 48 px target) and visual baselines at 1440 and 390 (`apps/web/src/ui/Compass.tsx`, `packages/map-engine/src/camera.ts`, `apps/web/e2e/compass.spec.ts`)

## Phase 6: Polish

- [x] T022 Docs: `DESIGN.md` components (compass, search box, map labels and their type sizes), `README.md` data setup (`UBAC_BASEMAP_DIR`, `pnpm basemap:extract`, `pnpm basemap:muntanya`, Java 25), and a check that `pnpm check`, e2e and the bundle budget pass with all of the feature in (SC-010: 15 KB gzip or less added) (`DESIGN.md`, `README.md`)

## Dependencies

- T001, T002, T003, T004, T005 and T006 have no dependencies. T002, T003, T005 and T006 can run in parallel with each other and with T004.
- T007 needs T004 and T005 (real archives to cut).
- T008 needs T002, T003, T006 and T007. T009 and T010 need T008. T011 needs T008 and can run in parallel with T009 and T010 (separate file).
- T012 needs T009, T010 and T011. T013 needs T012 and Alex. T014 needs T013.
- T015 and T016 have no dependencies and can run in parallel. T017 needs T001 and T015. T018 needs T016 and T017. T019 needs T017. T020 needs T015 (it can run before the UI exists).
- T021 needs T001 only; it can run at any time after the mockups are validated, in parallel with US1 and US2.
- T022 needs T014, T018, T019 and T021.
- Outside this feature: hosting both archives on R2 is part of 001's T034 (T014 adds them to its list).

## Parallel examples

- Right after approval: T001 (mockups), T002 (glyphs), T003 (serving), T004 (custom layer size), T005 (extract), T006 (label helpers), T015 (Photon client) and T016 (camera rule) touch different files.
- After T008: T009 and T010 in sequence (same file), T011 alongside them.
- After T001 is validated: T021 (compass) and T017 (search box) alongside the US1 work.

## Implementation strategy

1. Compass first if Alex wants something visible quickly: T001 then T021, one small PR.
2. MVP of the names (US1): T002 to T009 give peaks with elevation on the map; T010 and T011 complete the classes; T012 and T013 fix the density with Alex before T014 builds the final archives.
3. Search (US2) runs in parallel with US1, since it shares no files with it: T015, T016, then T017 to T020.
4. T022 closes the feature.

## Piste colour by grade (#144)

- [x] T035 Colour resort pistes by their own grade in Relief, grey wherever slope or danger colours can be on the map (FR-007, FR-022): `piste:difficulty` in `ubac-muntanya.yml`, `pista` tokens, `packages/map-engine/src/labels/piste-grades.ts`. The mountain archives must be rebuilt for the colours to show.

## Glacier surfaces (#146)

- [x] T036 Glacier surfaces with a crevasse warning from z11 (FR-023, FR-024): `glacier_area` polygons in `ubac-muntanya.yml`, `glacera` token, `packages/map-engine/src/glacier/`, one line in each legend and in the point card. The mountain archives must be rebuilt for the ice to show.
