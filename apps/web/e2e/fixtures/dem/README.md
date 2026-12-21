# DEM fixture

`aneto-z10.pmtiles` holds four Mapterhorn tiles around the Aneto (z10, x 513 to 514, y 377 to
378), copied byte for byte from `planet.pmtiles` (terrarium WebP). The terrain baselines of
`readable.spec.ts` read it instead of the live archive.

Elevation data: Mapterhorn, https://mapterhorn.com/attribution.

To write it again, from the repo root:
`node --import ./scripts/register-ts.mjs packages/slope-build/src/dem-fixture.ts`.
