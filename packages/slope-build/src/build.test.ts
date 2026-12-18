import type { TileId } from '@ubac/map-engine/slope'
import { PMTiles } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { type BuildInput, buildTiles, type DemImage, type DemReader } from './build'
import { FAKE_SIZE, MemorySource } from './fake-server'
import { demTile } from './fixtures'
import { writePmtiles } from './pmtiles-writer'
import { readClassPng } from './png'
import { tileBbox } from './regions'

// Four z13 tiles around Aneto, in a 2 x 2 block: 4110-4111 by 3020-3021. The west column climbs
// 6.5 m per pixel (about 43 degrees, class 3), the east column 9 m per pixel (class 4).
const WEST = 4110
const SIZE = FAKE_SIZE
const elevation = (tx: number) => (x: number) =>
  tx === WEST ? 6.5 * x : 6.5 * SIZE + 9 * x
const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`

function tiles(...at: Array<[number, number]>) {
  return new Map(
    at.map(([x, y]) => [key({ z: 13, x, y }), demTile(SIZE, elevation(x))] as const),
  )
}
const ALL = tiles([4110, 3020], [4111, 3020], [4110, 3021], [4111, 3021])
const BOX = {
  ...tileBbox(13, 4110, 3020),
  east: tileBbox(13, 4111, 3020).east,
  south: tileBbox(13, 4110, 3021).south,
}

function fakeReader(
  map: Map<string, ReturnType<typeof demTile>>,
  over: { fail?: string; source?: Record<string, DemImage['source']> } = {},
) {
  const got: string[] = []
  const prefetched: string[][] = []
  const reader: DemReader = {
    async get(tile) {
      got.push(key(tile))
      if (over.fail === key(tile)) throw new Error('read failed')
      const image = map.get(key(tile))
      return image ? { image, source: over.source?.[key(tile)] ?? 'regional' } : undefined
    },
    async prefetch(list) {
      prefetched.push(list.map(key))
    },
  }
  return { reader, got, prefetched }
}
const input = (reader: DemReader, over: Partial<BuildInput> = {}): BuildInput => ({
  bbox: BOX,
  archive: { x: 32, y: 23 },
  reader,
  tileSize: SIZE,
  ...over,
})
const middle = (png: Uint8Array) => {
  const { indices, width } = readClassPng(png)
  return indices[(width / 2) * width + width / 2] as number
}

describe('buildTiles', () => {
  it('builds z13 class tiles and the pyramid up to z8, and reads back with pmtiles', async () => {
    const { reader } = fakeReader(ALL)
    const out = await buildTiles(input(reader))
    expect(out.stats.tilesByZoom).toEqual({ 13: 4, 12: 1, 11: 1, 10: 1, 9: 1, 8: 1 })

    const archive = new PMTiles(new MemorySource(writePmtiles(out.tiles)))
    const png = async (z: number, x: number, y: number) => {
      const got = await archive.getZxy(z, x, y)
      return got ? new Uint8Array(got.data) : undefined
    }
    expect(middle((await png(13, 4110, 3020)) as Uint8Array)).toBe(3)
    expect(middle((await png(13, 4111, 3021)) as Uint8Array)).toBe(4)

    // z12: the west quarter keeps class 3, the east quarter class 4 (steepest of each 2 x 2).
    const parent = readClassPng((await png(12, 2055, 1510)) as Uint8Array)
    const at = (x: number, y: number) => parent.indices[y * SIZE + x]
    expect(at(1, 1)).toBe(3)
    expect(at(SIZE - 2, 1)).toBe(4)
    expect(at(1, SIZE - 2)).toBe(3)
    for (const z of [11, 10, 9, 8]) {
      const top = readClassPng((await png(z, 4110 >> (13 - z), 3020 >> (13 - z))) as Uint8Array)
      expect(Math.max(...top.indices)).toBe(4)
    }
    expect(await png(13, 4112, 3020)).toBeUndefined()
  })

  it('counts the class of every z13 pixel', async () => {
    const { reader } = fakeReader(ALL)
    const { stats } = await buildTiles(input(reader))
    expect(stats.classCounts.reduce((a, b) => a + b, 0)).toBe(4 * SIZE * SIZE)
    expect(stats.classCounts[3]).toBeGreaterThan(0)
    expect(stats.classCounts[4]).toBeGreaterThan(0)
  })

  it('writes nothing for a tile the DEM does not have, never a flat one', async () => {
    const three = tiles([4110, 3020], [4111, 3020], [4110, 3021])
    const { reader } = fakeReader(three)
    const out = await buildTiles(input(reader))
    expect(out.stats.tilesByZoom[13]).toBe(3)
    expect(out.tiles.find((t) => t.z === 13 && t.x === 4111 && t.y === 3021)).toBeUndefined()
    const parent = out.tiles.find((t) => t.z === 12) as { data: Uint8Array }
    const { indices } = readClassPng(parent.data)
    // The south-east quarter has no children: class 0 there.
    const half = SIZE / 2
    for (let y = half; y < SIZE; y++)
      for (let x = half; x < SIZE; x++) expect(indices[y * SIZE + x]).toBe(0)
  })

  it('repeats the edge pixel only where a side neighbour is really absent, and counts it', async () => {
    const { reader } = fakeReader(ALL)
    const out = await buildTiles(input(reader))
    // Each of the four tiles has two sides with no tile next to it.
    expect(out.stats.edgeRepeats).toBe(8)
  })

  it('does not repeat an edge where the neighbour exists', async () => {
    // Same terrain, one tile alone: its west edge repeats; with its west neighbour it does not.
    const alone = await buildTiles(
      input(fakeReader(tiles([4111, 3020])).reader, { bbox: tileBbox(13, 4111, 3020) }),
    )
    const joined = await buildTiles(
      input(fakeReader(tiles([4110, 3020], [4111, 3020])).reader, {
        bbox: tileBbox(13, 4111, 3020),
      }),
    )
    const first = (o: typeof alone) =>
      readClassPng((o.tiles.find((t) => t.z === 13) as { data: Uint8Array }).data).indices
    expect(first(alone)[0] as number).toBeLessThan(first(joined)[0] as number)
  })

  it('asks for the box tiles and their side neighbours, once per z8 block', async () => {
    const { reader, prefetched } = fakeReader(ALL)
    await buildTiles(input(reader))
    expect(prefetched).toHaveLength(1)
    expect(new Set(prefetched[0]).size).toBe(12)
  })

  it('does not read tiles far outside the box', async () => {
    const { reader, got } = fakeReader(ALL)
    await buildTiles(input(reader))
    for (const k of got) {
      const [, x, y] = k.split('/').map(Number) as [number, number, number]
      expect(x).toBeGreaterThanOrEqual(4109)
      expect(x).toBeLessThanOrEqual(4112)
      expect(y).toBeGreaterThanOrEqual(3019)
      expect(y).toBeLessThanOrEqual(3022)
    }
  })

  it('fails the build when a tile cannot be read, with no output', async () => {
    const { reader } = fakeReader(ALL, { fail: '13/4111/3021' })
    await expect(buildTiles(input(reader))).rejects.toThrow('read failed')
  })

  it('fails when a tile is not the size the build was told', async () => {
    const { reader } = fakeReader(ALL)
    await expect(buildTiles(input(reader, { tileSize: 512 }))).rejects.toThrow(/512/)
  })

  it('counts tiles the DEM only has as an overscaled planet tile', async () => {
    const { reader } = fakeReader(ALL, { source: { '13/4110/3020': 'planet-overscaled' } })
    const { stats } = await buildTiles(input(reader))
    expect(stats.overscaledTiles).toBe(1)
  })

  it('gives the same bytes twice', async () => {
    const a = writePmtiles((await buildTiles(input(fakeReader(ALL).reader))).tiles)
    const b = writePmtiles((await buildTiles(input(fakeReader(ALL).reader))).tiles)
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })

})
