# Tasks: Dibuixar una línia i veure'n els gràfics

Two PRs. The first closes #200 (charts on an open GPX, tasks T006 to T010 of spec 004). The second closes #175.

- [x] T001 [US2] `sampleLine` and the steepest-of-each-stretch summary, pure; tests first on an invented relief of known slope, with gaps, one point and a very long line (`packages/map-engine/src/track/`)
- [x] T002 [US2] Figures and the two charts in the line panel, slope class colours, a mark on the map by mouse, finger and arrow keys; with this, T006 to T010 of spec 004 (`apps/web/src/track/`)
- [x] T003 [US1] Draw mode: add, move, undo, clear, leave; mouse, finger and keyboard; the point readout waits meanwhile (`apps/web/src/track/`)
- [x] T004 [US1] End to end: SC-001 to SC-004, forbidden words test, axe, visual baselines at 1440 and 390 (`apps/web/e2e/`)
- [x] T005 [US2] One slope chart as a line, a soft curve, a trim floor, a question before a GPX replaces a drawn line and tap correction (#246)
