// Writes the forest fixture of the e2e tests: tiles of the forest archives around the Aneto and
// the Aiguille du Midi, byte for byte. Reads the archives `scripts/forest_tiles.py` wrote.
// Run from the repo root: node --import ./scripts/register-ts.mjs packages/slope-build/src/forest-fixture.ts
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { fileSource } from './fixture'
import { writePmtiles } from './pmtiles-writer'

const FROM = process.env.UBAC_FOREST_DIR || join(homedir(), 'ubac-data', 'forest')
const OUT = new URL('../../../apps/web/e2e/fixtures/forest/', import.meta.url)
/** The z12 tiles of each region; their parents down to z9 go with them. */
const PLACES = {
  pyrenees: [
    [2054, 1510],
    [2055, 1510],
  ],
  alps: [
    [2125, 1458],
    [2126, 1458],
  ],
} as const
/** Byte 99 of a PMTiles header is the tile type; 4 is WebP. The writer only knows PNG and MVT. */
const WEBP = 4

await mkdir(OUT, { recursive: true })
for (const [region, places] of Object.entries(PLACES)) {
  const name = `forest-${region}.pmtiles`
  const file = fileSource(join(FROM, name))
  const source = new PMTiles(file)
  const tiles = new Map<string, { z: number; x: number; y: number; data: Uint8Array }>()
  for (const [atX, atY] of places) {
    for (let z = 9; z <= 12; z++) {
      const [x, y] = [atX >> (12 - z), atY >> (12 - z)]
      const tile = await source.getZxy(z, x, y)
      if (!tile) throw new Error(`No tile ${z}/${x}/${y} in ${name}`)
      tiles.set(`${z}/${x}/${y}`, { z, x, y, data: new Uint8Array(tile.data) })
    }
  }
  const metadata = (await source.getMetadata()) as Record<string, unknown>
  const archive = writePmtiles([...tiles.values()], { metadata })
  archive[99] = WEBP
  await writeFile(new URL(name, OUT), archive)
  console.log(`${name}: ${archive.length} bytes, ${tiles.size} tiles`)
  file.close()
}
