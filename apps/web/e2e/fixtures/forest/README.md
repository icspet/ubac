# Forest fixture

`forest-pyrenees.pmtiles` and `forest-alps.pmtiles` hold a few tiles of the forest archives that
`scripts/forest_tiles.py` writes, copied byte for byte: z9 to z12 around the Aneto (z12 2054/1510
and 2055/1510) and the Aiguille du Midi (z12 2125/1458 and 2126/1458). The e2e server reads them
instead of the archives of the whole regions.

The winter view also needs the slope classes of a region. The slope fixture has the Pyrenees only,
so the Alps tiles are of use once a slope fixture of the Alps exists.

## Attribution

Adapted from © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)
processed by ESA WorldCover consortium. CC BY 4.0, https://doi.org/10.5281/zenodo.7254221.

To write it again, from the repo root, with the archives in `UBAC_FOREST_DIR` (default
`~/ubac-data/forest`):
`node --import ./scripts/register-ts.mjs packages/slope-build/src/forest-fixture.ts`.
