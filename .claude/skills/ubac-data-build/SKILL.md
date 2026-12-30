---
name: ubac-data-build
description: Rebuild the Ubac map data (slope class archives and name archives) on Alex's computer. Use for a seasonal update, a new region, a change in slope-build or basemap-build, or when an archive is missing or stale.
---

Details: `packages/slope-build/README.md` and the data sections of `README.md`. This is the order, the
cost and what goes wrong.

## Before

- Data lives outside the repo: `~/ubac-data/slope` and `~/ubac-data/basemap`. Never commit it.
- Check free disk space. The slope cache is about 5.5 GB; the OpenStreetMap files are about 45 GB.
- Copy the archives you are about to replace. A build overwrites them.
- On Windows, stop `pnpm dev` and `pnpm preview`: an open archive cannot be replaced, and the build fails
  at the very end. If the server is Alex's, ask.

## Slope

`pnpm slope:build --region pyrenees`, then `--region alps`. The Alps took 43 minutes the first time. With
the same sources and code, a second run skips everything.

- Leave `--concurrency` at 6. Mapterhorn is a free service.
- `build.lock` left by a crash is deleted by hand, once you have checked that no build is running.
- An archive over 512 MB breaks the limit Alex set (SC-010 of spec 001). The largest today is 343 MB.

## Names

1. `pnpm basemap:extract` needs the `pmtiles` command (`PMTILES_BIN`). About 760 MB for both regions.
2. `pnpm basemap:muntanya --region pyrenees` (about 12 minutes, reads the 36 GB Europe file) and
   `--region alps` (about a minute). They need Java 25 and `planetiler.jar` 0.11 (`PLANETILER_JAR`).

If the style starts to use another basemap layer, the extract must keep it: it drops the rest.

## Gaps between avalanche regions

`uv run scripts/bulletin_gaps.py --check` compares the hatched strips with the official shapes. Run it
when a season starts: the services redraw their regions then. If it fails, run it without `--check`
and commit `apps/web/src/map/bulletin-gaps.geojson`. GitLab answers 429 to many downloads in an hour.

## After

1. Read the manifests: sources, dates and, for slope, `overscaledTiles`.
2. For slope, run `pnpm validate:slope` and `pnpm validate:slope-report`. A lower score is a stop,
   not a note. The second one compares 100,000 points with the last report, writes the new one in
   `specs/001-capa-pendents/informe.md` and `.json`, and stops without writing when a class, a
   massif or the coverage is worse. Commit the report with the change that caused the rebuild.
   `UBAC_ACCEPT=1` writes a worse report: only when Alex has accepted the reason.
   Then `pnpm slope:seams` (about 20 minutes) looks for steps where tiles and models meet and writes
   `specs/001-capa-pendents/costures.md`. It never stops by itself: compare it with the one before.
3. Run the `ubac-map-look` skill in both regions.
4. If the format changed, rebuild the fixtures (`pnpm slope:fixture`, `pnpm basemap:fixture`).
5. Tell Alex the sizes before and after, and the date of each source.
