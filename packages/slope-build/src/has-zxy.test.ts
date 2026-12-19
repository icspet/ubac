import { pmtilesArchive } from '@ubac/map-engine/class-source'
import { bytesToHeader, PMTiles, type RangeResponse, type Source, tileIdToZxy } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { type PmtilesTile, tileIdOf, writePmtiles } from './pmtiles-writer'

/** In-memory `Source` that records each range the reader asks for. */
class MemorySource implements Source {
  readonly ranges: Array<[number, number]> = []
  private readonly bytes: Uint8Array
  constructor(bytes: Uint8Array) {
    this.bytes = bytes
  }
  getKey() {
    return 'memory'
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    this.ranges.push([offset, length])
    const slice = this.bytes.slice(offset, offset + length)
    return { data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) }
  }
}

describe('pmtilesArchive.hasZxy against getZxy', () => {
  it('agrees at every position of an archive with leaf directories and run-length entries', async () => {
    let seed = 777
    const random = () => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0
      return seed / 2 ** 32
    }
    const tiles: PmtilesTile[] = []
    const add = (z: number, x: number, y: number, data: Uint8Array) => tiles.push({ z, x, y, data })

    // Scattered z12 tiles with their own random bytes: too many entries for the 16 KB root.
    const seen = new Set<number>()
    while (seen.size < 20_000) {
      const x = Math.floor(random() * 4096)
      const y = Math.floor(random() * 4096)
      if (seen.has(x * 4096 + y)) continue
      seen.add(x * 4096 + y)
      add(
        12,
        x,
        y,
        Uint8Array.from({ length: 4 + Math.floor(random() * 200) }, () =>
          Math.floor(random() * 256),
        ),
      )
    }
    // z8: a run of 4000 neighbouring ids with identical bytes (one run-length entry), then a gap,
    // then a second run with the same bytes (deduplicated, but a separate entry).
    const same = Uint8Array.from([9, 9, 9, 9])
    const base8 = tileIdOf(8, 0, 0)
    const runs = [
      [1000, 4999],
      [6000, 6999],
    ] as const
    for (const [from, to] of runs)
      for (let id = base8 + from; id <= base8 + to; id++) {
        const [z, x, y] = tileIdToZxy(id)
        add(z, x, y, same)
      }

    const bytes = writePmtiles(tiles)
    const header = bytesToHeader(bytes.slice(0, 127).buffer as ArrayBuffer)
    expect(header.leafDirectoryLength).toBeGreaterThan(0)
    expect(header.numTileEntries).toBeLessThan(header.numAddressedTiles)
    expect(header.minZoom).toBe(8)
    expect(header.maxZoom).toBe(12)

    const withGet = pmtilesArchive(new PMTiles(new MemorySource(bytes)))
    const lookupSource = new MemorySource(bytes)
    const withHas = pmtilesArchive(new PMTiles(lookupSource))

    const positions: Array<[number, number, number]> = []
    // Run edges and the gaps around them, and the ids just outside the z8 range.
    for (const [from, to] of runs)
      for (const id of [from - 1, from, from + 1, to - 1, to, to + 1])
        positions.push(tileIdToZxy(base8 + id) as [number, number, number])
    positions.push(tileIdToZxy(base8) as [number, number, number])
    positions.push(tileIdToZxy(base8 + 65_535) as [number, number, number])
    // Zooms outside the header range, and in range with nothing there.
    for (const z of [0, 5, 7, 9, 11, 13, 14]) positions.push([z, 0, 0], [z, 2 ** z - 1, 2 ** z - 1])
    // Every written tile, and the neighbours of the scattered ones.
    for (const t of tiles) positions.push([t.z, t.x, t.y])
    for (const t of tiles.slice(0, 2000)) positions.push([t.z, (t.x + 1) % 4096, t.y])

    let present = 0
    for (const [z, x, y] of positions) {
      const expected = (await withGet.getZxy(z, x, y)) !== undefined
      if (expected) present++
      expect(await withHas.hasZxy(z, x, y), `${z}/${x}/${y}`).toBe(expected)
    }
    expect(present).toBeGreaterThan(20_000)
    expect(present).toBeLessThan(positions.length)
    // Directories only: nothing at or past the tile data.
    for (const [offset, length] of lookupSource.ranges)
      expect(offset + length).toBeLessThanOrEqual(header.tileDataOffset)
  }, 120_000)
})
