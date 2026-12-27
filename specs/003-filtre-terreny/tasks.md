# Tasks: Filtre del terreny

**Input**: `specs/003-filtre-terreny/spec.md` and `plan.md`. Two cards. They do not wait for #170.

## Phase 1: User Stories 1 and 2 - Filtre (P1, P2), card #156

- [x] T001 [US1] Browser or archive: on two production builds in turns, on a simulated phone, time from turning the filter on to the whole view painted, with slope on and off, computing in the worker against reading a test archive with the same slope and aspect; record medians in `validation.md`; stop and change the plan if the browser is more than 10 % slower in either case (SC-008) (`specs/003-filtre-terreny/validation.md`)
- [ ] T002 [P] [US1] Mockups with `/ubac-mockups` at 1440 and 390: filter panel with aspect rose, fixed slope limits and elevation range, folded state with a one-tap clear, three veil options over snow, rock and the four slope classes; Alex picks before T005 (`.claude/skills/ubac-mockups/references/`)
- [x] T003 [P] [US1] Aspect and match, pure: aspect from the Horn gradient, none under 5 degrees, N across zero, open top slope limit, elevation range, empty conditions; tests written first, with a reference computed another way for SC-002 and tile borders (`packages/map-engine/src/slope/`)
- [x] T004 [US1] Paint the filter in the tile worker with WebGL2 from the z13 relief already in memory, repaint without downloads on a change and when a neighbour arrives, same pixels as the CPU functions of T003, counts per tile for the four states; tests for SC-001 and SC-005 (`packages/map-engine/src/slope/`, `packages/map-engine/src/layers/`)
- [x] T005 [US1] Filter panel, the note "This filter describes the shape of the ground, not the conditions." with the bulletin link, "Nothing in view matches this filter", "Zoom in to see the filter", aspect in the point readout; 48 px targets, keyboard and screen reader (`apps/web/src/ui/`)
- [ ] T006 [US2] Keep the filter across layers, reloads and links, with a bad link opening without a filter; format agreed with #155; unit tests on the round trip (`apps/web/src/`)
- [ ] T007 [US1] End to end, axe, forbidden words test, visual baselines at 1440 and 390, SC-003 and SC-004 measured (`apps/web/e2e/`, `specs/003-filtre-terreny/validation.md`)

## Phase 1b: the filter as a view, card #264

- [x] T009 [US1] Filter as a map view, kept settings, soft blue fill and edge painted once at z13; hatch, top bar button and the mix with Slope removed (`apps/web/src/`, `packages/map-engine/src/`)

## Phase 2: User Story 3 - Zones planes (P2), card #174

- [x] T008 [US3] "Flat" preset in the filter panel: slope under 5 degrees with the filter's own mark, "Flat ground can lie below slopes that avalanche." always in view, no data never shown as flat; tests. The threshold is still to be checked with Alex on places Alex knows (`packages/map-engine/src/slope/`, `apps/web/src/ui/`)

## Phase 3: sharper mark, card #315

- [x] T010 [US1] Paint the filter at z14 and z15 between the z13 pixels, as the slope colours are, with the point card reading there; pixel tests against the CPU at both zooms and at tile borders (`packages/map-engine/src/slope/`, `apps/web/e2e/filter-pixels.spec.ts`)

## Dependencies

- T001, T002 and T003 can run in parallel. The tile worker (T002 of spec 005, #203) comes with this card.
- T004 needs T001 and T003. T005 needs T002 and T004. T006 needs T005. T007 needs T006. T008 needs T004.
