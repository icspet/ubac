# Tasks: Ground with no data

Card #355. One PR. Stop and ask Alex if the JS total passes 500 KB.

- [ ] T001 [US1] Work out the ground with no data in view as pure functions, tests first: down the pyramid to z13, merged rectangles, failed tiles, and the summary for the legend; measure the cost of a tilted view at z10 (`packages/map-engine/src/unknown/`; FR-002, FR-007, FR-008)
- [ ] T002 [US1] Paint it grey under the colours of Slope, Filter and Winter, with one named colour shared with Sun, and replace the 11 sample points of `useSlopeCoverage` with the same answer (FR-001, FR-003, FR-004)
- [ ] T003 [US2] Paint failed reads grey in the four views, Elevation included, and take the grey away when the data arrives; never over the colours of a coarser tile
- [ ] T004 [US2] Legend row in each view, texts that tell a gap from a failed read, and the note in the panel of a line (FR-005, FR-006, FR-010)
- [ ] T005 [US1] [US2] Browser tests at z10, z12 and z14 with partial coverage, and with reads cut and restored (SC-001 to SC-003); a look at the edge of the real data; baselines from CI
