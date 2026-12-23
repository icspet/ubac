# Tasks: Butlletí d'allaus sobre el mapa

One PR that closes #221. Starts when the view picker (#224) is merged.

- [x] T001 [US1] Bulletin reader, pure: day summary to one rating per region, service file to danger by elevation, problems, aspects, validity and source; unknown or malformed values become no bulletin; tests first on a trimmed recorded day with Catalonia, Aran, Aragon, Andorra and France (`packages/map-engine/src/bulletin/`)
- [x] T002 [US1] Region layer: shapes, official colours in the tokens, number in each region, hatch for no bulletin; unit test that only this view uses the colours and that no missing state gets one (`packages/map-engine/src/bulletin/`, `packages/design-tokens/`)
- [x] T003 [US1] "Avalanche" entry in the picker, legend with day, five levels, the two notes and the official link, today and tomorrow, loading and error states (`apps/web/src/ui/`)
- [x] T004 [US2] Region card on tap: danger by elevation, problems, aspects, service, validity, expired, official link (`apps/web/src/ui/`)
- [x] T005 [US1] End to end on recorded data, axe, keyboard, forbidden words test, visual baselines at 1440 and 390, and one manual comparison with the live source of the day (`apps/web/e2e/`)
- [x] T006 [US2] Aspect rose, danger numbers in the brand font, Today and Tomorrow with the moving highlight, and buttons that stay still (#247)
