import { gunzipSync } from 'node:zlib'
import {
  bytesToHeader,
  Compression,
  type Header,
  PMTiles,
  type RangeResponse,
  zxyToTileId as readerTileId,
  type Source,
  TileType,
  tileIdToZxy,
} from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { type PmtilesTile, tileIdOf, writePmtiles } from './pmtiles-writer'

/** In-memory `Source` that also records each range the reader asks for. */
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

const open = (bytes: Uint8Array) => new PMTiles(new MemorySource(bytes))
const header = (bytes: Uint8Array): Header =>
  bytesToHeader(bytes.slice(0, 127).buffer as ArrayBuffer)
const tile = (z: number, x: number, y: number, data: number[]): PmtilesTile => ({
  z,
  x,
  y,
  data: Uint8Array.from(data),
})
const bytesOf = async (archive: PMTiles, z: number, x: number, y: number) => {
  const got = await archive.getZxy(z, x, y)
  return got ? Array.from(new Uint8Array(got.data)) : undefined
}

describe('tileIdOf', () => {
  it('matches the Hilbert ids of the pmtiles reader, and inverts through it', () => {
    for (let z = 0; z <= 13; z++) {
      const max = 2 ** z - 1
      for (const [x, y] of [
        [0, 0],
        [max, 0],
        [0, max],
        [max, max],
        [Math.floor(max / 3), Math.floor((2 * max) / 3)],
      ] as const) {
        const id = tileIdOf(z, x, y)
        expect(id).toBe(readerTileId(z, x, y))
        expect(tileIdToZxy(id)).toEqual([z, x, y])
      }
    }
  })

  it('rejects a tile outside its zoom level', () => {
    expect(() => tileIdOf(3, 8, 0)).toThrow(/outside/)
    expect(() => tileIdOf(3, 0, -1)).toThrow(/outside/)
    expect(() => tileIdOf(3, 1.5, 0)).toThrow(/outside/)
  })
})

describe('writePmtiles round trip', () => {
  it('reads back a few tiles and returns undefined for the absent ones', async () => {
    const tiles = [
      tile(13, 4110, 3021, [1, 2, 3]),
      tile(12, 2055, 1510, [4, 5]),
      tile(13, 4111, 3021, [6]),
    ]
    const archive = open(writePmtiles(tiles))
    expect(await bytesOf(archive, 13, 4110, 3021)).toEqual([1, 2, 3])
    expect(await bytesOf(archive, 12, 2055, 1510)).toEqual([4, 5])
    expect(await bytesOf(archive, 13, 4111, 3021)).toEqual([6])
    expect(await bytesOf(archive, 13, 4112, 3021)).toBeUndefined()
    expect(await bytesOf(archive, 12, 0, 0)).toBeUndefined()
    // Outside the zoom range the reader answers before reading any directory.
    expect(await bytesOf(archive, 14, 0, 0)).toBeUndefined()
  })

  it('does not depend on the order of the input', () => {
    const a = [tile(5, 1, 1, [1]), tile(5, 2, 1, [2]), tile(4, 0, 0, [3])]
    expect(writePmtiles([...a].reverse())).toEqual(writePmtiles(a))
  })

  it('keeps the root directory inside the first 16 KB and uses leaves for tens of thousands of tiles', async () => {
    // 50,000 scattered z12 tiles with random lengths and bytes: nothing for run-length, delta
    // coding or gzip to shrink, so the root cannot list them all.
    let seed = 12345
    const random = () => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0
      return seed / 2 ** 32
    }
    const seen = new Set<number>()
    const tiles: PmtilesTile[] = []
    while (tiles.length < 50_000) {
      const x = Math.floor(random() * 4096)
      const y = Math.floor(random() * 4096)
      if (seen.has(x * 4096 + y)) continue
      seen.add(x * 4096 + y)
      const data = Uint8Array.from({ length: 4 + Math.floor(random() * 200) }, () =>
        Math.floor(random() * 256),
      )
      tiles.push({ z: 12, x, y, data })
    }
    const bytes = writePmtiles(tiles)
    const h = header(bytes)
    expect(h.numAddressedTiles).toBe(50_000)
    expect(h.numTileEntries).toBe(50_000)
    expect(h.numTileContents).toBe(50_000)
    expect(h.leafDirectoryLength).toBeGreaterThan(0)
    expect(h.rootDirectoryOffset).toBe(127)
    expect(h.rootDirectoryOffset + h.rootDirectoryLength).toBeLessThanOrEqual(16_384)

    const source = new MemorySource(bytes)
    const archive = new PMTiles(source)
    for (const i of [0, 1, 999, 4096, 4097, 20_000, 49_999]) {
      const t = tiles[i] as PmtilesTile
      expect(await bytesOf(archive, t.z, t.x, t.y)).toEqual(Array.from(t.data))
    }
    // Every tile, once, to catch an off-by-one at a leaf boundary.
    for (const t of tiles) {
      const got = await archive.getZxy(t.z, t.x, t.y)
      expect(Array.from(new Uint8Array(got?.data ?? []))).toEqual(Array.from(t.data))
    }
    expect(source.ranges[0]).toEqual([0, 16_384])
  }, 60_000)

  it('writes the metadata as JSON the reader returns', async () => {
    const metadata = { name: 'slope', attribution: 'Mapterhorn', nested: { a: [1, 2] } }
    const archive = open(writePmtiles([tile(0, 0, 0, [1])], { metadata }))
    expect(await archive.getMetadata()).toEqual(metadata)
    expect(await open(writePmtiles([tile(0, 0, 0, [1])])).getMetadata()).toEqual({})
  })
})

describe('deduplication and run-length', () => {
  const flat = Array.from({ length: 1000 }, (_, i) => i % 251)

  it('stores identical tiles with contiguous ids as one entry with one copy of the bytes', async () => {
    // z6 holds 4096 tiles; the Hilbert ids of z6 are one contiguous range.
    const tiles: PmtilesTile[] = []
    const first = tileIdOf(6, 0, 0)
    for (let id = first; id < first + 1000; id++) {
      const [z, x, y] = tileIdToZxy(id)
      tiles.push({ z, x, y, data: Uint8Array.from(flat) })
    }
    const bytes = writePmtiles(tiles)
    const h = header(bytes)
    expect(h.numAddressedTiles).toBe(1000)
    expect(h.numTileEntries).toBe(1)
    expect(h.numTileContents).toBe(1)
    expect(h.tileDataLength).toBe(1000)
    // One copy of the tile plus a header and small directories, far under 1000 copies.
    expect(bytes.length).toBeLessThan(1000 + 400)
    const archive = open(bytes)
    for (const t of [tiles[0], tiles[500], tiles[999]] as PmtilesTile[]) {
      expect(await bytesOf(archive, t.z, t.x, t.y)).toEqual(flat)
    }
    const [z, x, y] = tileIdToZxy(first + 1000)
    expect(await bytesOf(archive, z, x, y)).toBeUndefined()
  })

  it('shares the bytes of identical tiles that are not neighbours, with one entry each', async () => {
    const tiles = [
      tile(8, 0, 0, flat),
      tile(8, 5, 0, [9, 9]),
      tile(8, 9, 9, flat),
      tile(8, 20, 20, flat),
    ]
    const bytes = writePmtiles(tiles)
    const h = header(bytes)
    expect(h.numAddressedTiles).toBe(4)
    expect(h.numTileContents).toBe(2)
    expect(h.tileDataLength).toBe(1000 + 2)
    const archive = open(bytes)
    expect(await bytesOf(archive, 8, 9, 9)).toEqual(flat)
    expect(await bytesOf(archive, 8, 20, 20)).toEqual(flat)
    expect(await bytesOf(archive, 8, 5, 0)).toEqual([9, 9])
  })

  it('throws when two different tiles get the same hash', () => {
    const tiles = [tile(3, 0, 0, [1]), tile(3, 1, 0, [2])]
    expect(() => writePmtiles(tiles, { hash: () => 'same' })).toThrow(/same hash/)
    expect(
      header(writePmtiles([tile(3, 0, 0, [1]), tile(3, 1, 0, [1])], { hash: () => 'same' }))
        .numTileContents,
    ).toBe(1)
  })

  it('does not merge a run across a gap in the ids', async () => {
    const tiles = [tile(3, 0, 0, [7]), tile(3, 7, 7, [7])]
    const bytes = writePmtiles(tiles)
    expect(header(bytes).numTileEntries).toBe(2)
    expect(await bytesOf(open(bytes), 3, 1, 1)).toBeUndefined()
  })

  it('rejects a repeated tile and an empty tile', () => {
    expect(() => writePmtiles([tile(2, 1, 1, [1]), tile(2, 1, 1, [2])])).toThrow(/twice/)
    expect(() => writePmtiles([tile(2, 1, 1, [])])).toThrow(/empty/)
  })
})

describe('determinism', () => {
  it('gives the same bytes on two runs and from a copy of the input', () => {
    const make = () => {
      const tiles: PmtilesTile[] = []
      for (let i = 0; i < 3000; i++)
        tiles.push(tile(7, i % 128, Math.floor(i / 128), [i % 7, (i >> 3) & 255]))
      return tiles
    }
    const options = { metadata: { name: 'slope', version: 1 } }
    const a = writePmtiles(make(), options)
    const b = writePmtiles(make(), options)
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })

  it('puts no timestamp or platform byte in the gzip streams', () => {
    const bytes = writePmtiles([tile(0, 0, 0, [1])], { metadata: { a: 1 } })
    const h = header(bytes)
    const meta = bytes.slice(h.jsonMetadataOffset, h.jsonMetadataOffset + h.jsonMetadataLength)
    // Bytes 4 to 7 are the gzip modification time, byte 9 the operating system.
    expect(Array.from(meta.slice(4, 8))).toEqual([0, 0, 0, 0])
    expect(meta[9]).toBe(255)
    expect(JSON.parse(gunzipSync(meta).toString())).toEqual({ a: 1 })
  })
})

describe('header', () => {
  it('records the counts, zoom range, type and compression', () => {
    const tiles = [tile(13, 4110, 3021, [1]), tile(9, 257, 188, [2]), tile(11, 1028, 755, [1])]
    const bytes = writePmtiles(tiles)
    expect(Array.from(bytes.slice(0, 7))).toEqual(Array.from(Buffer.from('PMTiles')))
    const h = header(bytes)
    expect(h.specVersion).toBe(3)
    expect(h.minZoom).toBe(9)
    expect(h.maxZoom).toBe(13)
    expect(h.tileType).toBe(TileType.Png)
    expect(h.tileCompression).toBe(Compression.None)
    expect(h.internalCompression).toBe(Compression.Gzip)
    expect(h.clustered).toBe(true)
    expect(h.numAddressedTiles).toBe(3)
    expect(h.numTileContents).toBe(2)
    expect(h.rootDirectoryOffset).toBe(127)
    // The sections follow each other with no gaps and end at the end of the file.
    expect(h.jsonMetadataOffset).toBe(h.rootDirectoryOffset + h.rootDirectoryLength)
    expect(h.leafDirectoryOffset).toBe(h.jsonMetadataOffset + h.jsonMetadataLength)
    expect(h.tileDataOffset).toBe(h.leafDirectoryOffset + (h.leafDirectoryLength ?? 0))
    expect(h.tileDataOffset + (h.tileDataLength ?? 0)).toBe(bytes.length)
  })

  it('writes vector tiles with gzip tile compression when asked (the label archives)', () => {
    const h = header(
      writePmtiles([tile(10, 1, 2, [1, 2, 3])], { tileType: 'mvt', tileCompression: 'gzip' }),
    )
    expect(h.tileType).toBe(TileType.Mvt)
    expect(h.tileCompression).toBe(Compression.Gzip)
  })

  it('derives bounds and centre from the tiles when none are given', () => {
    // Zoom 1 tile (0,0) is the north-west quarter of the world.
    const h = header(writePmtiles([tile(1, 0, 0, [1])]))
    expect(h.minLon).toBeCloseTo(-180, 6)
    expect(h.maxLon).toBeCloseTo(0, 6)
    expect(h.maxLat).toBeCloseTo(85.0511287, 5)
    expect(h.minLat).toBeCloseTo(0, 6)
    expect(h.centerLon).toBeCloseTo(-90, 6)
    expect(h.centerLat).toBeCloseTo(42.5255644, 5)
    expect(h.centerZoom).toBe(1)
  })

  it('takes bounds and centre from the options when given', () => {
    const h = header(
      writePmtiles([tile(13, 4110, 3021, [1])], {
        bounds: { west: -2, south: 42.2, east: 3.4, north: 43.1 },
        center: { lon: 0.65, lat: 42.65, zoom: 8 },
      }),
    )
    expect([h.minLon, h.minLat, h.maxLon, h.maxLat]).toEqual([-2, 42.2, 3.4, 43.1])
    expect([h.centerLon, h.centerLat, h.centerZoom]).toEqual([0.65, 42.65, 8])
  })
})

describe('empty archive', () => {
  it('is rejected, because the format has no zoom range or bounds for it', () => {
    expect(() => writePmtiles([])).toThrow(/no tiles/i)
  })
})
