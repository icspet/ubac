# Tasks: Obrir un GPX i veure'l en 3D

**Input**: `specs/004-obrir-gpx/spec.md` and `plan.md`. Two cards, one PR each.

## Phase 1: User Story 1 - Veure la meva baixada sobre el terreny (P1), card #161

- [x] T001 [US1] GPX reader, pure: GPX 1.0 and 1.1 text to segments of points (position, optional elevation) plus the track name as plain text; typed errors `not-gpx`, `no-line` and `too-large`; rules of plan decisions 1 to 4; unit tests written first for several tracks and segments, routes only, waypoints only, namespace prefixes, CDATA, comments, entities, an external entity and a nested-entity bomb that stay unexpanded, truncated, empty and non-XML input, bad coordinates and missing elevations (`packages/map-engine/src/track/parse-gpx.ts`)
- [x] T002 [P] [US1] Track layers and camera, pure where possible: GeoJSON source, casing and line above the slope and below the labels, start and end marks told apart by shape, `cameraForTrack` (plan decision 6); unit tests on layer order, on colours (no `risc` token, no green, tokens only) and on the camera for a short, a long and a one-place track at 1440 and 390 (`packages/map-engine/src/track/track-layer.ts`, `packages/map-engine/src/track/track-camera.ts`)
- [x] T003 [US1] Open a file: "Open GPX" button with the system file picker, drag and drop on desktop, reading in a worker, the track code loaded on first use, a newer file cancels an older read, a failed file keeps the map and the previous line; messages for not a GPX, no line in it, and too large; nothing about the file in storage, the URL or the console (`apps/web/src/ui/OpenTrack.tsx`, `apps/web/src/track/worker.ts`)
- [x] T004 [US1] Open line panel: track name as text, the note "A recorded track says where someone went, not that it can be skied today." always in view, and a remove button that clears the line and its data; it must not cover the slope legend or the view switcher at 1440 or 390; 48 px targets (`apps/web/src/track/TrackPanel.tsx`, `apps/web/src/app.css`)
- [x] T005 [US1] End to end: open by button and by drop, camera frames the whole line, reduced motion jumps, remove; SC-002 (no request carries the marker name or coordinates of the file); SC-005 with every bad file, the 50 MB one generated in the test; axe and keyboard only; visual baselines at 1440 and 390 over the slope classes; SC-001, SC-004 and SC-006 measured and recorded in `validation.md` (`apps/web/e2e/track.spec.ts`, `specs/004-obrir-gpx/validation.md`)

## Phase 2: User Stories 2 and 3 - Llegir i retallar el recorregut (P2, P3), second card

- [x] T006 [US2] Summary, pure: distance, ascent, descent, highest and lowest elevation, profile points; gaps between segments add nothing; rules of plan decisions 9 and 10; unit tests on synthetic tracks of known length and ascent, with noise, without elevations and with some missing (`packages/map-engine/src/track/summary.ts`)
- [x] T007 [P] [US3] Trim, pure: metres hidden at the start and the end, cutting between points, never changing the original; unit tests across segments, trimming everything and undoing (`packages/map-engine/src/track/trim.ts`)
- [x] T008 [US2] Numbers and profile in the panel: figures with units in mono, "Elevation from the file" or "Elevation from the terrain data", profile followed by finger, mouse and arrow keys with a mark on the line, no React render per move (`apps/web/src/track/TrackPanel.tsx`)
- [x] T009 [US3] Trim controls: two native range inputs, applied to the map, the figures and the profile, and an undo (`apps/web/src/track/TrackPanel.tsx`)
- [ ] T010 [US2] End to end for US2 and US3, axe, visual baselines at 1440 and 390, and SC-003 on Alex's real files, run on Alex's computer with only the error percentages recorded (`apps/web/e2e/track.spec.ts`, `specs/004-obrir-gpx/validation.md`)

## Card #134: Exportar GPX

- [x] T011 Export the open line, drawn or from a file, as GPX 1.1 in the browser, with the trim applied and nothing personal of the file (FR-013; `packages/map-engine/src/track/write-gpx.ts`, `apps/web/src/track/ExportButton.tsx`, `apps/web/e2e/export.spec.ts`)

## Card #165: Vista des del cim

- [x] T012 Stand at the highest end of the line and look down it, from a button of its panel (FR-016; `packages/map-engine/src/track/from-the-top.ts`, `apps/web/src/track/useTopView.ts`, `apps/web/e2e/top-view.spec.ts`)

## Dependencies

- T001 and T002 have no dependencies. T003 needs both. T004 needs T003. T005 needs T004.
- T006 needs T001. T007 needs T001. T008 needs T004 and T006. T009 needs T007 and T008. T010 needs T009, and Alex's files for SC-003.
