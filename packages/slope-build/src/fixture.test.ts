import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { afterEach, describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TileId } from '@ubac/map-engine/slope'
import {
  buildFixture,
  checkFixtureSize,
  FIXTURE_FLAT,
  FIXTURE_MAX_BYTES,
  FIXTURE_STEEP,
  type FixtureVersion,
  fixtureTiles,
  readFixtureInput,
  writeReadmeVersion,
} from './fixture'
import type { ManifestEntry } from './manifest'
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

/**
 * A small source archive shaped like a real one: the three steep z13 tiles and two more on each
 * side, the whole pyramid above them down to z8, the flat tile and a sibling of it.
 */
function sourceArchive(options: { flat?: Uint8Array; drop?: string } = {}): Uint8Array {
  const level = new Map<string, { x: number; y: number; indices: Uint8Array }>()
  const { y } = FIXTURE_STEEP[0] as TileId
  for (let x = 4108; x <= 4112; x++) level.set(`${x}/${y}`, { x, y, indices: steepIndices() })
  const tiles: PmtilesTile[] = []
  const push = (z: number, t: { x: number; y: number; indices: Uint8Array }) => {
    if (`${z}/${t.x}/${t.y}` !== options.drop)
      tiles.push({ z, x: t.x, y: t.y, data: writeClassPng(t.indices, SIZE, SIZE) })
  }
  for (const t of level.values()) push(13, t)
  let current = level
  for (let z = 12; z >= 8; z--) {
    const parents = new Map<string, { x: number; y: number; indices: Uint8Array }>()
    for (const t of current.values()) {
      const px = t.x >> 1
      const py = t.y >> 1
      if (parents.has(`${px}/${py}`)) continue
      const child = (dx: number, dy: number) =>
        current.get(`${2 * px + dx}/${2 * py + dy}`)?.indices
      const indices = reduceTile([child(0, 0), child(1, 0), child(0, 1), child(1, 1)], SIZE)
      parents.set(`${px}/${py}`, { x: px, y: py, indices: indices as Uint8Array })
    }
    for (const t of parents.values()) push(z, t)
    current = parents
  }
  push(13, { ...FIXTURE_FLAT, indices: options.flat ?? new Uint8Array(SIZE * SIZE) })
  push(13, { x: FIXTURE_FLAT.x + 1, y: FIXTURE_FLAT.y, indices: new Uint8Array(SIZE * SIZE) })
  return writePmtiles(tiles, {
    metadata: SOURCE_METADATA,
    bounds: { west: -2.8125, south: 42.03, east: 5.625, north: 45.09 },
    center: { lon: 2.8, lat: 43.5, zoom: 8 },
  })
}

const VERSION: FixtureVersion = {
  file: 'slope-6-32-23.pmtiles',
  builtAt: '2026-12-18T17:15:39.323Z',
  node: 'v24.14.0',
  codeHash: 'f7b84ba857ff4f462e1f02b25e054d64ea1eaa49f8ca0acbfed5c9c3d29df090',
  sourceEtag: '"02727c2912042b120694175173b99f02-2339"',
  sourceLastModified: 'Sat, 12 Sep 2026 19:48:27 GMT',
}

const TILES = [
  '13/4109/3021',
  '13/4110/3021',
  '13/4111/3021',
  '12/2054/1510',
  '12/2055/1510',
  '11/1027/755',
  '10/513/377',
  '9/256/188',
  '8/128/94',
  '13/4097/3002',
]

describe('fixtureTiles', () => {
  test('lists the steep z13 tiles, their parents down to z8 once each, then the flat tile', () => {
    expect(fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, 8).map((t) => `${t.z}/${t.x}/${t.y}`)).toEqual(
      TILES,
    )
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
    expect(header.numAddressedTiles).toBe(10)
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
    expect(await fixture.getZxy(13, 4108, 3021)).toBeUndefined()
    expect(await fixture.getZxy(13, 4112, 3021)).toBeUndefined()
    expect(await fixture.getZxy(12, 2056, 1510)).toBeUndefined()
    expect(await fixture.getZxy(13, FIXTURE_FLAT.x + 1, FIXTURE_FLAT.y)).toBeUndefined()

    const metadata = (await fixture.getMetadata()) as Record<string, unknown>
    expect(metadata).toMatchObject(SOURCE_METADATA)
    expect(metadata.fixture).toMatchObject({
      ...VERSION,
      tiles: TILES,
    })
  })

  test('gives the same bytes twice', async () => {
    const a = await buildFixture(openArchive(sourceArchive()), { version: VERSION })
    const b = await buildFixture(openArchive(sourceArchive()), { version: VERSION })
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })

  test('fails when a tile of the chain is missing from the source', async () => {
    const source = openArchive(sourceArchive({ drop: '12/2054/1510' }))
    await expect(buildFixture(source, { version: VERSION })).rejects.toThrow('12/2054/1510')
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

describe('readFixtureInput', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })

  const entry = (over: Partial<ManifestEntry> = {}): ManifestEntry => ({
    file: 'slope-6-32-23.pmtiles',
    sources: [
      { name: '6-32-23', url: 'u', etag: VERSION.sourceEtag, lastModified: VERSION.sourceLastModified },
    ],
    codeHash: VERSION.codeHash,
    boxes: [],
    baseZoom: 13,
    pyramidZoom: 8,
    builtAt: VERSION.builtAt,
    node: VERSION.node,
    bytes: 4,
    tiles: 1,
    tilesByZoom: {},
    classShare: [],
    edgeRepeats: 0,
    overscaledTiles: 0,
    ...over,
  })

  function dataDir(e: ManifestEntry): string {
    const dir = mkdtempSync(join(tmpdir(), 'ubac-fixture-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'slope-6-32-23.pmtiles'), new Uint8Array(4))
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: 1, regions: { '6-32-23': e } }))
    return dir
  }

  test('gives the archive path and the version of its build', () => {
    const dir = dataDir(entry())
    expect(readFixtureInput(dir, { codeHash: VERSION.codeHash })).toEqual({
      path: join(dir, 'slope-6-32-23.pmtiles'),
      version: VERSION,
    })
  })

  test('says the folder is not found when it does not exist', () => {
    const dir = join(tmpdir(), 'ubac-fixture-missing-folder')
    expect(() => readFixtureInput(dir, { codeHash: VERSION.codeHash })).toThrow(/not found/)
  })

  test('fails when the archive was built with other code, unless allowed', () => {
    const dir = dataDir(entry())
    expect(() => readFixtureInput(dir, { codeHash: 'other' })).toThrow(/--allow-stale/)
    expect(readFixtureInput(dir, { codeHash: 'other', allowStale: true }).version).toEqual(VERSION)
  })

  test('fails when the manifest has no source entry for the archive', () => {
    const dir = dataDir(entry({ sources: [] }))
    expect(() => readFixtureInput(dir, { codeHash: VERSION.codeHash })).toThrow(/no source 6-32-23/)
  })

  test('fails when the manifest is not for the archive in the folder', () => {
    const dir = dataDir(entry({ bytes: 5 }))
    expect(() => readFixtureInput(dir, { codeHash: VERSION.codeHash })).toThrow(/manifest says 5/)
  })

  test('fails when the archive is not in the manifest', () => {
    const dir = dataDir(entry())
    mkdirSync(join(dir, 'empty'))
    writeFileSync(join(dir, 'empty', 'manifest.json'), JSON.stringify({ version: 1, regions: {} }))
    expect(() => readFixtureInput(join(dir, 'empty'), { codeHash: 'x' })).toThrow(/not in the manifest/)
  })
})

describe('writeReadmeVersion', () => {
  const readme = '# Arxiu\n\nText.\n\n## Versió de la font\n\nVell.\n'

  test('rewrites the version section and keeps the rest', () => {
    const out = writeReadmeVersion(readme, VERSION, 487_939, 10)
    expect(out.startsWith('# Arxiu\n\nText.\n\n## Versió de la font\n')).toBe(true)
    expect(out).not.toContain('Vell.')
    for (const part of [VERSION.builtAt, VERSION.node, VERSION.codeHash, VERSION.sourceEtag, '487939', '10'])
      expect(out).toContain(part as string)
    expect(writeReadmeVersion(out, VERSION, 487_939, 10)).toBe(out)
  })

  test('fails when the README has no version section', () => {
    expect(() => writeReadmeVersion('# Arxiu\n', VERSION, 1, 1)).toThrow(/Versió de la font/)
  })
})
