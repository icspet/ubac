import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { describe, expect, test } from 'vitest'
import {
  buildFixture,
  checkFixtureSize,
  FIXTURE_FLAT,
  FIXTURE_MAX_BYTES,
  FIXTURE_STEEP,
  fixtureTiles,
} from './fixture'
import { type PmtilesTile, writePmtiles } from './pmtiles-writer'
import { writeClassPng } from './png'
import { reduceTile } from './reduce'

const SIZE = 8

function memorySource(bytes: Uint8Array, key = 'memory'): Source {
  return {
    getKey: () => key,
    getBytes: async (offset, length): Promise<RangeResponse> => {
      const slice = bytes.slice(offset, offset + length)
      return { data: slice.buffer }
    },
  }
}

const openArchive = (bytes: Uint8Array) => new PMTiles(memorySource(bytes))

/** Class indices with every class from 0 to 4, so a reduce keeps some of each. */
function steepIndices(): Uint8Array {
  return Uint8Array.from({ length: SIZE * SIZE }, (_, i) => (i * 7) % 5)
}

/** The parent `reduceTile` makes from this child alone (its siblings absent). */
function parentOf(child: Uint8Array, x: number, y: number, size: number): Uint8Array {
  const children: [
    Uint8Array | undefined,
    Uint8Array | undefined,
    Uint8Array | undefined,
    Uint8Array | undefined,
  ] = [undefined, undefined, undefined, undefined]
  children[(y & 1) * 2 + (x & 1)] = child
  return reduceTile(children, size) as Uint8Array
}

const SOURCE_METADATA = {
  name: 'Ubac slope classes 6-32-23',
  description: 'Slope class per pixel.',
  attribution: 'Elevation: Mapterhorn',
  format: 1,
  baseZoom: 13,
  pyramidZoom: 8,
  codeHash: 'abc',
  boxes: [{ west: -2.8125, south: 42.03, east: 4.21875, north: 44.09 }],
  inputs: [{ name: '6-32-23', etag: '"e"' }],
  sources: [{ name: 'some DEM' }],
}

/** A small source archive shaped like a real one: the fixture chain, the flat tile, and extras. */
function sourceArchive(options: { flat?: Uint8Array; dropParentAt?: number } = {}): Uint8Array {
  const tiles: PmtilesTile[] = []
  let child = steepIndices()
  let { x, y } = FIXTURE_STEEP
  tiles.push({ z: 13, x, y, data: writeClassPng(child, SIZE, SIZE) })
  for (let z = 12; z >= 8; z--) {
    child = parentOf(child, x, y, SIZE)
    x >>= 1
    y >>= 1
    if (z !== options.dropParentAt) tiles.push({ z, x, y, data: writeClassPng(child, SIZE, SIZE) })
  }
  const flat = options.flat ?? new Uint8Array(SIZE * SIZE)
  tiles.push({ ...FIXTURE_FLAT, data: writeClassPng(flat, SIZE, SIZE) })
  // Tiles the fixture must leave out: a steep neighbour and a sibling of the flat tile.
  tiles.push({
    z: 13,
    x: FIXTURE_STEEP.x - 1,
    y: FIXTURE_STEEP.y,
    data: writeClassPng(steepIndices(), SIZE, SIZE),
  })
  tiles.push({
    z: 13,
    x: FIXTURE_FLAT.x + 1,
    y: FIXTURE_FLAT.y,
    data: writeClassPng(new Uint8Array(SIZE * SIZE), SIZE, SIZE),
  })
  return writePmtiles(tiles, {
    metadata: SOURCE_METADATA,
    bounds: { west: -2.8125, south: 42.03, east: 5.625, north: 45.09 },
    center: { lon: 2.8, lat: 43.5, zoom: 8 },
  })
}

const VERSION = {
  file: 'slope-6-32-23.pmtiles',
  builtAt: '2026-12-18T17:15:39.323Z',
  sourceEtag: '"02727c2912042b120694175173b99f02-2339"',
  sourceLastModified: 'Sat, 12 Sep 2026 19:48:27 GMT',
}

describe('fixtureTiles', () => {
  test('lists the steep z13 tile, its parents down to z8, then the flat tile', () => {
    expect(fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, 8)).toEqual([
      { z: 13, x: 4110, y: 3021 },
      { z: 12, x: 2055, y: 1510 },
      { z: 11, x: 1027, y: 755 },
      { z: 10, x: 513, y: 377 },
      { z: 9, x: 256, y: 188 },
      { z: 8, x: 128, y: 94 },
      { z: 13, x: 4097, y: 3002 },
    ])
  })
})

describe('checkFixtureSize', () => {
  test('accepts an archive at the limit and rejects one byte more', () => {
    expect(() => checkFixtureSize(new Uint8Array(FIXTURE_MAX_BYTES))).not.toThrow()
    expect(() => checkFixtureSize(new Uint8Array(FIXTURE_MAX_BYTES + 1))).toThrow(/500000/)
  })
})

describe('buildFixture', () => {
  test('copies exactly the chosen tiles, byte for byte, with the source metadata', async () => {
    const source = openArchive(sourceArchive())
    const bytes = await buildFixture(source, { version: VERSION })
    const fixture = openArchive(bytes)
    const header = await fixture.getHeader()
    expect(header.numAddressedTiles).toBe(7)
    expect(header.minZoom).toBe(8)
    expect(header.maxZoom).toBe(13)
    const sourceHeader = await source.getHeader()
    expect([header.minLon, header.minLat, header.maxLon, header.maxLat]).toEqual([
      sourceHeader.minLon,
      sourceHeader.minLat,
      sourceHeader.maxLon,
      sourceHeader.maxLat,
    ])
    for (const t of fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, 8)) {
      const got = await fixture.getZxy(t.z, t.x, t.y)
      const want = await source.getZxy(t.z, t.x, t.y)
      expect(got, `${t.z}/${t.x}/${t.y}`).toBeDefined()
      expect(
        Buffer.from((got as RangeResponse).data).equals(Buffer.from((want as RangeResponse).data)),
      ).toBe(true)
    }
    expect(await fixture.getZxy(13, FIXTURE_STEEP.x - 1, FIXTURE_STEEP.y)).toBeUndefined()
    expect(await fixture.getZxy(13, FIXTURE_FLAT.x + 1, FIXTURE_FLAT.y)).toBeUndefined()

    const metadata = (await fixture.getMetadata()) as Record<string, unknown>
    expect(metadata).toMatchObject(SOURCE_METADATA)
    expect(metadata.fixture).toMatchObject({
      ...VERSION,
      tiles: [
        '13/4110/3021',
        '12/2055/1510',
        '11/1027/755',
        '10/513/377',
        '9/256/188',
        '8/128/94',
        '13/4097/3002',
      ],
    })
  })

  test('gives the same bytes twice', async () => {
    const a = await buildFixture(openArchive(sourceArchive()), { version: VERSION })
    const b = await buildFixture(openArchive(sourceArchive()), { version: VERSION })
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })

  test('fails when a tile of the chain is missing from the source', async () => {
    const source = openArchive(sourceArchive({ dropParentAt: 10 }))
    await expect(buildFixture(source, { version: VERSION })).rejects.toThrow('10/513/377')
  })

  test('fails when the flat tile has a pixel above class 0', async () => {
    const flat = new Uint8Array(SIZE * SIZE)
    flat[5] = 1
    const source = openArchive(sourceArchive({ flat }))
    await expect(buildFixture(source, { version: VERSION })).rejects.toThrow(/not all class 0/)
  })

  test('fails above the size limit', async () => {
    const source = openArchive(sourceArchive())
    await expect(buildFixture(source, { version: VERSION, maxBytes: 200 })).rejects.toThrow(/limit/)
  })
})
