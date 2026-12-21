# DEM fixture

`aneto-z10.pmtiles` holds four Mapterhorn tiles around the Aneto (z10, x 513 to 514, y 377 to
378), copied byte for byte from `planet.pmtiles` (terrarium WebP). The terrain baselines of
`readable.spec.ts` read it instead of the live archive.

## Attribution

Elevation data: Mapterhorn, https://mapterhorn.com/attribution. The four tiles mix these sources,
listed by `coverage.pmtiles` at z10, with the producer and licence Mapterhorn's `attribution.json`
gives for each (read 2026-12-21):

| Source | Dataset | Producer | Licence |
| --- | --- | --- | --- |
| `es2a` | Modelo Digital del Terreno MDT02, 2 m | MDT02-cob2 2015-2021 CC-BY 4.0 scne.es | CC BY 4.0 |
| `es5a`, `es5c` | Digital Terrain Model 1st coverage, 5 m | CC-BY 4.0 scne.es 2025 | CC BY 4.0 |
| `frhd2154c` | MNT LiDAR HD, 0.5 m | Institut national de l'information géographique et forestière IGN | Licence Ouverte 2.0 |
| `frrgealti1metro`, `frrgealti5metro` | RGE ALTI, 1 m and 5 m | Institut national de l'information géographique et forestière IGN | Licence Ouverte 2.0 |
| `glo30` | Copernicus GLO-30, 30 m | DLR e.V. 2010-2014, Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA. All rights reserved. | COPERNICUS full, free and open license |

To write it again, from the repo root:
`node --import ./scripts/register-ts.mjs packages/slope-build/src/dem-fixture.ts`.
