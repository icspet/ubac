# Label archives for the e2e

Small cuts of the real label archives, so CI and the e2e never read the data folder (spec 002, T007,
FR-009). They are vector tiles (gzip), written by `pnpm basemap:fixture`. Each file is under
500000 bytes; `packages/basemap-build/src/fixture-committed.test.ts` fails above that.

## Attribution

Contains data from OpenStreetMap, ODbL 1.0 (https://www.openstreetmap.org/copyright), © OpenStreetMap
contributors. `basemap.pmtiles` is cut from the Protomaps basemap build (https://protomaps.com), whose
tiles are OpenStreetMap data under the same licence. `ubac-muntanya-pyrenees.pmtiles` is built by Ubac from
OpenStreetMap with Planetiler.

## What is inside

The tile of each peak at z10 and z12 (Aneto, Pica d'Estats), the tile of Dufourspitze at z10
(SC-004), every parent of those down to z0, and then the tiles around them, nearest first, until the
size limit. The mountain archive also holds the tile of a Cerler chairlift at z13 and z14 and the ring around it, where the passes, lifts and pistes begin. A tile that is not in the real archive is not in the fixture. `ubac-muntanya-pyrenees.pmtiles`
takes Aneto and Pica d'Estats from the Pyrenees build and Dufourspitze from the Alps build: the e2e reads this one file as the Pyrenees source; it also holds the Dufourspitze tile, so one file serves all of SC-004. There is no Alps file in the fixtures on purpose: its 404 is the missing-region case (FR-011).

| File | Bytes | Tiles | Source |
| --- | --- | --- | --- |
| `basemap.pmtiles` | 494952 | 11 | Protomaps daily build 20261218 (2026-12-18), extract of basemap.pmtiles, sha256 0cae9b06bbfb3a6eb8abf06adca9991c8955a37cfe648420eae6b211c1bf6a8a |
| `ubac-muntanya-pyrenees.pmtiles` | 496886 | 368 | Planetiler 0.11.0, OSM data of 2026-12-18T21:21:19Z |

## How to make them again

```sh
pnpm basemap:extract                      # basemap.pmtiles, needs the pmtiles CLI 1.31.2
pnpm basemap:muntanya --region pyrenees   # needs Java 25 and Planetiler 0.11
pnpm basemap:muntanya --region alps
pnpm basemap:fixture
```

`pnpm basemap:fixture` reads `UBAC_BASEMAP_DIR` (default `~/ubac-data/basemap`), makes no network
request, and gives the same bytes from the same sources.

Run it only when the schema or the source changes. Each run that changes the bytes adds about 1 MB to
the git history for good.
