# @ubac/slope-build

Offline build of the slope class archives (`slope-6-X-Y.pmtiles`), node only. The browser reads
classes; it computes no slope. Spec: `specs/001-capa-pendents/` (FR-015 to FR-017, SC-007).

## Run it

```sh
pnpm slope:build --region pyrenees
pnpm slope:build --region alps
pnpm slope:build --region alps --archive 6-33-22   # one z6 archive of the region
pnpm slope:build --region pyrenees --force         # rebuild even if nothing changed
```

The build ends with a warning for each archive of the run, built or skipped, that is over the limit of
SC-010 (`ARCHIVE_MAX_BYTES` in `src/archive-size.ts`). It does not fail.

`--concurrency N` (1 to 16, default 6) sets the parallel range requests. Keep it low: the
Mapterhorn endpoint is free (constitution VI).

`pnpm slope:seams` looks for steps in the elevation, which would paint a slope that is not there: at
the borders of the tiles, and where Mapterhorn joins two national models. It reads the tiles that the
builds left in the cache and only downloads the outlines of the models (`coverage.pmtiles`). It writes
`specs/001-capa-pendents/costures.md`, and every step it finds in `seams.json` in the data folder.
`pnpm slope:seams 6-32-23` prints the report of one archive and leaves the one in `specs/` as it is.

## Where the data goes

`UBAC_SLOPE_DIR` is the data folder. If it is not set the build uses `~/ubac-data/slope`, which
on Alex's laptop is `C:/Users/aljua/ubac-data/slope`. Nothing in it is committed.

```text
slope-6-32-23.pmtiles   output, one per z6 region
manifest.json           sources (ETag), code hash, box, date, node version, per region
cache/<archive>/        DEM tiles read so far, kept between runs
```

## How it reads the DEM

The regional Mapterhorn archives hold z13 to z17 and are huge (`6-32-23.pmtiles`, the
Pyrenees, is 314 GB), so they are never downloaded. The build reads the z13 tiles it needs and
their four side neighbours with range requests through `pmtiles`, a few at a time, and keeps
each tile on disk under `cache/`. Reads that fail with a network error or a 5xx are retried with
growing waits and then fail the build. The disk cache belongs to the archive's ETag: when the
ETag changes the cache of that archive is deleted. A second run with the same ETags makes one
HEAD request per source and nothing else.

Where the regional archive has no z13 tile, `dem-source` uses the z12 planet tile stretched to
z13, and the manifest counts those tiles (`overscaledTiles`). A tile the DEM does not have at
all gets no class tile. A tile that fails to read stops the build; it never becomes a flat tile.
The edge pixel is repeated only where a side neighbour does not exist, and `edgeRepeats` in the
manifest counts them.

## Which tiles it builds

Plain bounding boxes in `src/regions.ts` (Pyrenees 42.2 to 43.1 N and -2.0 to 3.4 E, Alps
43.8 to 48.0 N and 5.5 to 15.5 E, the boxes of T014), mapped to z6 archives. There is no relief
filter: a filter needs a threshold on elevation or relief, and that is a product decision. Each box is snapped outward to the z8 grid (`snapToZp`), so a z8 tile is built whole or not at
all and no pyramid parent has a child outside the built area (which would paint real terrain as
under 30 degrees). The snapped boxes hold 10 240 (Pyrenees) and 55 296 (Alps) z13 tiles. Tiles of
lowland compress to a few bytes because identical tiles are stored once. The header bounds of an
archive are the box around its built z8 tiles; they are not a coverage mask, the client reads
coverage from tile absence (T031). The exact boxes are in the metadata under `boxes`.

The build fails when the archive being built has no file (404) instead of building it from the
planet archive alone, and it takes `build.lock` in the data folder so two builds cannot run at
once. A crashed build leaves the lock behind: delete it by hand.

## Memory

One z6 region at a time, one z8 block at a time, depth first: a parent is reduced from its four
children (`reduceTile`) as soon as they exist, its PNG is kept, and the children are dropped.
The tile PNGs of a region (up to about 0.7 GB for the biggest Alps region) are written at the
end through the PMTiles writer, to `slope-6-X-Y.pmtiles.tmp`, then renamed.

## Node

`.nvmrc` pins node 22.18 (the first 22.x that strips types by default), the root `engines` says
`>=22.18`, and CI reads `.nvmrc` and runs `cli.ts --help` as a smoke test. `tsconfig` has
`erasableSyntaxOnly`. The CLI runs the TypeScript sources with node's own type
stripping (`scripts/register-ts.mjs` resolves the extensionless imports), so the sources avoid
syntax that needs compiling: no enums, no parameter properties. The manifest keeps the node
version; two builds with the same inputs and node version give the same bytes.
