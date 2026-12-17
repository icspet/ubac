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

- [x] T007 [US2] Point readout: on tap or hover show elevation (m) and slope (°) in a small card with mono figures, "Sense dades" when missing; e2e test (`apps/web/src/ui/PointReadout.tsx`)

## Phase 5: Polish

- [x] T008 Measure slope time per tile in the perf test; move the computation into a Web Worker if it exceeds 4 ms on the main thread (`packages/map-engine/src/slope/worker.ts`)
- [ ] T009 No visible seams in the slope layer at tile borders, using neighbouring tiles or a buffer (`packages/map-engine/src/slope/protocol.ts`)
- [ ] T010 Check slope against official maps at 5 Pyrenees control points (ICGC) and record results in `specs/001-capa-pendents/validation.md`

## Dependencies

- T002 and T003 have no dependencies. T004 needs T002 and T003.
- T005 needs T004. T006 needs T005. T007 needs T002.
- T008 and T009 need T005. T010 needs T006.
