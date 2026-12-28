# Tasks: Drawn winter map

Card #172. Three PRs, in order. Each one stops and asks Alex if the JS total passes 500 KB.

## PR 1: snow and rock

- [x] T001 [US1] Skeleton of the view, layer and worker job, built and measured: JS total against 500 KB (FR-009), with the plan's estimate beside it
- [x] T002 [US1] Winter paint as a pure function, tests first: light, rock, noise from world position, same edge in two neighbour tiles, cool colours from a `hivern` token (`packages/map-engine/src/winter/`)
- [x] T003 [US1] Job in the paint worker, fed by `reliefImage` for the tile and its four side neighbours, and under zoom 13 by the slope classes of the tile; raster source and layer from zoom 9 to 15, under the glacier hatch and under the basemap water
- [x] T004 [US2] "Winter" view, legend with the two sentences of FR-002, bulletin link, glacier note, and the states: far, outside the region, loading, failed with retry
- [ ] T005 [US2] Browser tests with invented relief, forbidden words, 390 px (done), baselines from CI (not done)
- [x] T006 Main thread time per tile in `perf.spec.ts`; share of rock ground at z13 lost at z12 and z11; extra relief reads per screen
- [x] T007 ADR-0007: drawn in the browser, not precomputed pictures

## PR 2: forest and water

- [x] T008 `scripts/forest_tiles.py`: PMTiles per region from ESA WorldCover 2021, z9 to z12, 514 px, every tile of the region stored; real sizes written in the plan
- [x] T009 [US1] Read the forest tile and paint trees (lakes are the basemap's), tests first; a tile with no forest data is not painted
- [x] T010 [US2] Region taken from the forest archive, credit of FR-012, drop "Forests and lakes are not drawn yet."

## PR 3: detail

- [x] T011 [US1] Tune hollows and rock on the 3D map (both already painted with a radius in metres), time measured again
- [ ] T012 Captures at Aneto and Chamonix beside the trial's (SC-001, SC-002), looked at before the merge
- [ ] T013 Time to a snowy screen on the iPhone 13 and the OPPO (SC-003); needs Alex's phones
