import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMTiles } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { FIXTURE_FILES, FIXTURE_MAX_BYTES, PEAKS, RESORT, tileOf } from './fixture'

const dir = new URL('../../../apps/web/e2e/fixtures/basemap/', import.meta.url)
const path = (name: string) => fileURLToPath(new URL(name, dir))

/** A `pmtiles` source over the bytes of a committed file. */
const open = (name: string) => {
  const bytes = readFileSync(path(name))
  return new PMTiles({
    getKey: () => name,
    getBytes: async (offset, length) => {
      const slice = bytes.subarray(offset, offset + length)
      return { data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) }
    },
  })
}

describe('committed label fixtures', () => {
  for (const name of Object.values(FIXTURE_FILES)) {
    it(`${name} exists and is under ${FIXTURE_MAX_BYTES} bytes`, () => {
      expect(existsSync(path(name)), `${name} is missing: run pnpm basemap:fixture`).toBe(true)
      expect(statSync(path(name)).size).toBeLessThanOrEqual(FIXTURE_MAX_BYTES)
    })
  }

  it('has the tiles around Aneto and Pica d Estats at z10 and z12 in both archives (SC-004)', async () => {
    for (const name of Object.values(FIXTURE_FILES)) {
      const archive = open(name)
      for (const peak of [PEAKS.aneto, PEAKS.picaDEstats]) {
        for (const z of [10, 12]) {
          const { x, y } = tileOf(peak.lat, peak.lon, z)
          expect(await archive.getZxy(z, x, y), `${name} ${z}/${x}/${y}`).toBeDefined()
        }
      }
    }
  })

  it('has the Dufourspitze tile at z10 in both archives (SC-004)', async () => {
    for (const name of Object.values(FIXTURE_FILES)) {
      const { x, y } = tileOf(PEAKS.dufourspitze.lat, PEAKS.dufourspitze.lon, 10)
      expect(await open(name).getZxy(10, x, y), name).toBeDefined()
    }
  })

  it('has the ski resort tiles at z13 and z14 in the mountain archive (T010, T011)', async () => {
    const archive = open(FIXTURE_FILES.muntanya)
    for (const z of [13, 14]) {
      const { x, y } = tileOf(RESORT.lat, RESORT.lon, z)
      expect(await archive.getZxy(z, x, y), `${z}/${x}/${y}`).toBeDefined()
    }
  })

  it('has vector tiles with gzip compression and names its sources in the metadata', async () => {
    for (const name of Object.values(FIXTURE_FILES)) {
      const archive = open(name)
      const header = await archive.getHeader()
      expect(header.tileType).toBe(1)
      expect(header.tileCompression).toBe(2)
      const metadata = (await archive.getMetadata()) as { fixture?: { source?: string } }
      expect(metadata.fixture?.source, name).toBeTruthy()
    }
  })

  it('has a README that gives the command and the source versions', () => {
    const readme = readFileSync(path('README.md'), 'utf8')
    expect(readme).toContain('pnpm basemap:fixture')
    expect(readme).toMatch(/20261218/)
    expect(readme).toMatch(/Planetiler 0\.11/)
  })

  it('credits OpenStreetMap (ODbL 1.0) and Protomaps in the README (constitution VI)', () => {
    const readme = readFileSync(path('README.md'), 'utf8')
    expect(readme).toContain('Contains data from OpenStreetMap, ODbL 1.0')
    expect(readme).toContain('https://www.openstreetmap.org/copyright')
    expect(readme).toMatch(/Protomaps/)
    expect(readme).toMatch(/only when the schema or the source changes/)
  })
})
