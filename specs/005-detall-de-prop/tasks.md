# Tasks: Detall de prop

**Input**: `specs/005-detall-de-prop/spec.md` and `plan.md`. Two cards, one PR each.

## Phase 1: User Story 1 - Relleu a z15 (P1), card #139

- [ ] T001 [US1] Finest elevation tile, pure: for a tile from z13 to z15, read the regional archive, or climb to the finest parent that exists and resample its window; tell a missing tile (404 or absent) from a failed read; unit tests written first for each level missing, a missing archive, a 503, an abort and a window at each corner of the parent (`packages/map-engine/src/slope/dem-source.ts`)
- [ ] T002 [US1] Tile worker: decode, resample and encode off the main thread, with cancellation and errors that keep their cause; bytes of tiles that exist pass through untouched; unit tests on the message contract (`packages/map-engine/src/`, `apps/web/src/map/worker.ts`)
- [ ] T003 [US1] `ubac-relief://` protocol for terrain and hillshade up to z15, sharing reads between both and with the point readout, base URL from an env variable, the early read of the planet index kept; e2e on a mock archive that z15 is asked for where it exists, that a hole shows the parent, and that a 503 logs and keeps coarser relief (`packages/map-engine/src/protocols.ts`, `packages/map-engine/src/style.ts`, `apps/web/e2e/`)
- [ ] T004 [US1] Look at it: captures of Aneto, Aiguille du Midi and Bec des Rosses at zoom 15 at 1440 and 390, plus two borders between a fine and a coarse source; fix seams if any show; visual baselines (`apps/web/e2e/`)
- [ ] T005 [US1] Measure SC-001, SC-005, SC-006, SC-007 and SC-008 on two production builds in turns, choose the kept-tile size, and record them in `validation.md`; `pnpm perf --phone` steps ready for Alex (`specs/005-detall-de-prop/validation.md`)

## Phase 2: User Story 2 - Pendent sense quadrats (P1), card #170

- [ ] T006 [US2] `slopeAt`, pure: bilinear degrees between z13 pixel centres with the Horn window of today; property tests written first: between the least and the greatest of the four pixels, equal to today's value at a pixel centre, continuous across a tile border, and 45 or more where all four are; a one-pixel steep face keeps its degrees at the centre (`packages/map-engine/src/slope/`)
- [ ] T007 [US2] Point readout: read what the map paints, interpolated from zoom 13 up and the pixel below, and read again when a pinned point crosses zoom 13; update FR-022 and SC-009 of spec 001 in the same PR; tests for SC-002 (`packages/map-engine/src/slope/point.ts`, `apps/web/src/ui/PointReadout.tsx`)
- [ ] T008 [P] [US2] `gradedColour`, pure, with the end colours in the design tokens; tests that every step at 30, 35, 40 and 45 is larger than any change inside a class, also under simulated colour blindness (`packages/map-engine/src/slope/palette.ts`, `packages/design-tokens/`)
- [ ] T009 [US2] Paint z13 to z15 from degrees in the tile worker, class tile as the fallback, coverage still from the archives; legend swatches show each gradient; update FR-002 and FR-003 of spec 001 in the same PR; e2e for the fallback and for coverage outside the regions (`packages/map-engine/src/slope/`, `apps/web/src/ui/SlopeLegend.tsx`)
- [ ] T010 [US2] Measure SC-002 to SC-005 on the three places with today's classes as reference, record them, capture the look at zoom 12, 13 and 15 at 1440 and 390 with the two options for 45 and over, and get Alex's yes before merging; visual baselines (`specs/005-detall-de-prop/validation.md`, `apps/web/e2e/`)

## Dependencies

- T001 and T002 have no dependencies. T003 needs both. T004 and T005 need T003.
- T006 and T008 have no dependencies. T007 needs T006. T009 needs T002, T006 and T008. T010 needs T007 and T009, and Alex.
- T002 is shared. #170 waits for #139, or takes T002 with it if it goes first.
- The own copy of the relief belongs to #66.
