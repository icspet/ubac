# Tasks: Snow stations

Card #176, first delivery: the Pyrenees and the French Alps. One PR. Stop and ask Alex if the JS total passes 500 KB.

- [x] T001 [US1] Read both sources as pure functions, tests first: units, UTC hours, empty and zero, unordered rows, impossible values, names, the turn of the year, and the 24 h and 48 h limits (`packages/map-engine/src/stations/`)
- [x] T002 [US1] Load them: private requests, the French file read in a worker, 30 minutes in memory, one source failing without the other; JS total measured against 500 KB (FR-010, FR-011, FR-012)
- [x] T003 [US1] "Stations" view with its icon and layer (dot or ring, depth in cm), and the station card by tap and by keyboard; no point readout in this view (FR-001, FR-005, FR-006, FR-007)
- [x] T004 [US2] Legend with the two sentences of FR-002, the key, the "i", sources, credit and bulletin link; states for loading, a failed source with retry and no station in view; the sentences in the panel of a line
- [x] T005 [US2] Browser tests with invented answers, forbidden words, 390 px, and ten stations checked against the real sources (SC-001); baselines from CI
