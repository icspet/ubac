import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import { fileSource } from './fixture'

/** The z12 tiles of the committed forest fixture; their parents down to z9 are in it too. */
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

test.each(Object.entries(PLACES))('holds the forest of %s, from z9 to z12', async (region, at) => {
  const path = fileURLToPath(
    new URL(`../../../apps/web/e2e/fixtures/forest/forest-${region}.pmtiles`, import.meta.url),
  )
  expect(statSync(path).size).toBeLessThan(100_000)
  const file = fileSource(path)
  try {
    const archive = new PMTiles(file)
    for (const [x, y] of at) {
      for (let z = 9; z <= 12; z++) {
        expect(await archive.getZxy(z, x >> (12 - z), y >> (12 - z)), `${z}`).toBeDefined()
      }
    }
  } finally {
    file.close()
  }
})
