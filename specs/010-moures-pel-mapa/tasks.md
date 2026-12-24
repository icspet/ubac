# Tasks: Moure's pel mapa

Two PRs for #155. The first (#273) did US1 to US3; the second does US4 and closes the card.

- [x] T001 [US1] Camera written as a hash, saved when the map rests and opened when the address says none; a line held out of the address is not saved (`packages/map-engine/src/camera.ts`, `apps/web/src/ui/viewState.ts`, `apps/web/src/map/`, `apps/web/src/track/holdHash.ts`)
- [x] T002 [US2] 3D button beside the compass, waiting for a flight to end (`apps/web/src/ui/MapTools.tsx`)
- [x] T003 [US3] "Where I am": one reading for each press, dot, accuracy ring, rounded camera, dot clear of panels and marked behind ridges (`apps/web/src/ui/useLocation.ts`, `packages/map-engine/src/location/`, `apps/web/src/map/inset.ts`)
- [x] T004 Privacy, layout at seven screen sizes and reduced motion in `apps/web/e2e/find-your-way.spec.ts`
- [ ] T005 Try on a real iPhone and Android phone (Alex)
- [x] T006 [US4] Pinned point in the address and in "Copy link", opened from a link (`packages/map-engine/src/views/address.ts`, `apps/web/src/App.tsx`, `apps/web/src/ui/useAddress.ts`, `apps/web/src/map/`)
- [x] T007 [US4] Class swatch beside the slope figure (`apps/web/src/ui/SlopeSwatch.tsx`)
- [x] T008 [US4] Coordinates and copy button on the pinned card, shared with "Copy link" (`apps/web/src/ui/CopyButton.tsx`)
- [x] T009 [US4] JS budget to 450 KB gzip (`scripts/bundle-budget.mjs`)
