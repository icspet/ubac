# Tasks: Vistes del mapa

One PR that closes #224 and #222.

- [ ] T001 [US1] View list and `setView`, pure where possible: one colour view at a time, slope unchanged, saved view with the old slope key as fallback; unit tests first (`packages/map-engine/src/views/`, `apps/web/src/ui/`)
- [ ] T002 [US2] Elevation layer from the hillshade source in 500 m steps, cool scale in the tokens; unit tests on order, steps and colours (`packages/map-engine/src/layers/`, `packages/design-tokens/`)
- [ ] T003 [US1] View picker in place of the slope toggle, with room for five views, and the elevation legend; e2e by mouse and keyboard, axe, reload, SC-001 and SC-002, and visual baselines at 1440 and 390 (`apps/web/src/ui/`, `apps/web/e2e/`)
