import { readFileSync } from 'node:fs'
import { PMTiles } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { type RegionArchive, regionsAlong, regionsAt, regionsInTile } from './region-at'

const bytes = readFileSync(
  new URL('../../../../apps/web/e2e/fixtures/bulletin/eaws-regions.pmtiles', import.meta.url),
)
const archive = new PMTiles({
  getKey: () => 'fixture',
  getBytes: async (offset, length) => ({
    data: bytes.buffer.slice(
      bytes.byteOffset + offset,
      bytes.byteOffset + offset + length,
    ) as ArrayBuffer,
  }),
})
const at = (lng: number, lat: number) => regionsAt(archive, lng, lat, '2026-12-22')

describe('the region of a point, from the recorded shapes', () => {
  it.each([
    ['ES-CT-RF', 0.824, 42.515],
    ['ES-CT-PP', 1.681, 42.439],
    ['ES-CT-L-01', 0.79, 42.742],
    ['AD-01', 1.681, 42.565],
    ['FR-66', -0.17, 42.918],
  ])('%s', async (region, lng, lat) => {
    expect(await at(lng as number, lat as number)).toEqual([region])
  })

  it('has none outside every region, or with no tile', async () => {
    expect(await at(2.35, 42.0)).toEqual([])
    expect(await at(-150, 3)).toEqual([])
  })
})

describe('the regions of the points of a line', () => {
  it('are those of each point, with each tile read once', async () => {
    let tiles = 0
    const counted: RegionArchive = {
      getHeader: () => archive.getHeader(),
      getZxy: (...args) => {
        tiles++
        return archive.getZxy(...args)
      },
    }
    const points: [number, number][] = [
      [1.681, 42.565],
      [1.681, 42.439],
      [1.6811, 42.4391],
      [2.35, 42.0],
    ]
    expect(await regionsAlong(counted, points, '2026-12-22')).toEqual([
      ['AD-01'],
      ['ES-CT-PP'],
      ['ES-CT-PP'],
      [],
    ])
    expect(tiles).toBeLessThan(points.length)
  })
})

/** One square region of 1000 units from 1000,1000, as a vector tile. */
function square(id: string, properties: Record<string, string> = {}) {
  const varint = (value: number): number[] =>
    value > 127 ? [(value % 128) | 128, ...varint(Math.floor(value / 128))] : [value]
  const field = (number: number, body: number[]) => [
    (number << 3) | 2,
    ...varint(body.length),
    ...body,
  ]
  const text = (value: string) => [...new TextEncoder().encode(value)]
  const zigzag = (value: number) => (value << 1) ^ (value >> 31)
  const entries = Object.entries({ id, ...properties })
  const ring = [
    9,
    zigzag(1000),
    zigzag(1000),
    26,
    zigzag(1000),
    0,
    0,
    zigzag(1000),
    zigzag(-1000),
    0,
    15,
  ]
  const feature = [
    ...field(
      2,
      entries.flatMap((_, i) => [i, i]),
    ),
    (3 << 3) | 0,
    3,
    ...field(4, ring.flatMap(varint)),
  ]
  const layer = [
    ...field(1, text('micro-regions')),
    ...field(2, feature),
    ...entries.flatMap(([key]) => field(3, text(key))),
    ...entries.flatMap(([, value]) => field(4, field(1, text(value)))),
    (5 << 3) | 0,
    ...varint(4096),
  ]
  return new Uint8Array(field(3, layer))
}

describe('a point against a shape', () => {
  const tile = square('X-1', { start_date: '2025-01-01', end_date: '2027-01-01' })
  const found = (x: number, y: number, margin = 10, day = '2026-12-24') =>
    regionsInTile(tile, { x: x / 4096, y: y / 4096 }, margin / 4096, day)

  it('is inside, or within the margin of its border', () => {
    expect(found(1500, 1500)).toEqual(['X-1'])
    expect(found(995, 1500)).toEqual(['X-1'])
    expect(found(2008, 2000)).toEqual(['X-1'])
    expect(found(985, 1500)).toEqual([])
  })

  it('is not there before its first day or from its last', () => {
    expect(found(1500, 1500, 10, '2024-12-31')).toEqual([])
    expect(found(1500, 1500, 10, '2027-01-01')).toEqual([])
  })
})

describe('the margin of a border, in metres on the ground', () => {
  // The square spans 1000 to 2000 of 4096 of the z10 tile 515, 378.
  const archive = {
    getHeader: async () => ({ maxZoom: 10 }),
    getZxy: async () => ({ data: square('X-1').slice().buffer as ArrayBuffer }),
  } as unknown as RegionArchive
  const lngOf = (units: number) => ((515 + units / 4096) / 1024) * 360 - 180
  const latOf = (units: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (378 + units / 4096)) / 1024))) * 180) / Math.PI
  // A unit of this tile is about 7 m here.
  const west = (units: number) => regionsAt(archive, lngOf(1000 - units), latOf(1500), '2026-12-24')

  it('takes a point some 60 m outside, and not one some 200 m outside', async () => {
    expect(await west(8)).toEqual(['X-1'])
    expect(await west(28)).toEqual([])
  })
})
