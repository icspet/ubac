// Writes the DEM fixture of the e2e tests: a few Mapterhorn tiles around the Aneto, byte for byte.
// Run from the repo root: node --import ./scripts/register-ts.mjs packages/slope-build/src/dem-fixture.ts
import { writeFile } from 'node:fs/promises'
import { PMTiles } from 'pmtiles'
import { writePmtiles } from './pmtiles-writer'

const SOURCE = 'https://download.mapterhorn.com/planet.pmtiles'
const OUT = new URL('../../../apps/web/e2e/fixtures/dem/aneto-z10.pmtiles', import.meta.url)
/** Byte 99 of a PMTiles header is the tile type; 4 is WebP. The writer only knows PNG and MVT. */
const WEBP = 4

const planet = new PMTiles(SOURCE)
const tiles = []
for (const y of [377, 378]) {
  for (const x of [513, 514]) {
    const tile = await planet.getZxy(10, x, y)
    if (!tile) throw new Error(`No tile 10/${x}/${y} in ${SOURCE}`)
    tiles.push({ z: 10, x, y, data: new Uint8Array(tile.data) })
  }
}
const archive = writePmtiles(tiles, { metadata: { attribution: 'Mapterhorn' } })
archive[99] = WEBP
await writeFile(OUT, archive)
console.log(`${OUT.pathname}: ${archive.length} bytes`)
