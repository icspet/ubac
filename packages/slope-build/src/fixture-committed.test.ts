import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMTiles, type RangeResponse } from 'pmtiles'
import { afterAll, expect, test } from 'vitest'
import {
  committedFixtureClasses,
  FIXTURE_DIR,
  FIXTURE_FILE,
  FIXTURE_FLAT,
  FIXTURE_MAX_BYTES,
  FIXTURE_STEEP,
  fileSource,
  fixtureTiles,
} from './fixture'
import { readClassPng } from './png'
import { PYRAMID_ZOOM } from './regions'

// Reads back the committed archive in apps/web/e2e/fixtures/slope, as the client would.
const path = fileURLToPath(new URL(FIXTURE_FILE, FIXTURE_DIR))
const readme = fileURLToPath(new URL('README.md', FIXTURE_DIR))
const file = fileSource(path)
const archive = new PMTiles(file)
afterAll(() => file.close())

async function classes(z: number, x: number, y: number): Promise<Uint8Array> {
  const got = await archive.getZxy(z, x, y)
  expect(got, `${z}/${x}/${y}`).toBeDefined()
  return readClassPng(new Uint8Array((got as RangeResponse).data)).indices
}

test('the committed fixture is under the size limit', () => {
  expect(readFileSync(path).length).toBeLessThanOrEqual(FIXTURE_MAX_BYTES)
})

test('the committed fixture holds exactly the chosen tiles', async () => {
  const header = await archive.getHeader()
  const wanted = fixtureTiles(FIXTURE_STEEP, FIXTURE_FLAT, PYRAMID_ZOOM)
  expect(header.numAddressedTiles).toBe(wanted.length)
  expect([header.minZoom, header.maxZoom]).toEqual([PYRAMID_ZOOM, 13])
  for (const t of wanted)
    expect(await archive.getZxy(t.z, t.x, t.y), `${t.z}/${t.x}/${t.y}`).toBeDefined()
  // The next tile out on each side is not there: the client must see it as missing.
  expect(await archive.getZxy(13, 4108, 3021)).toBeUndefined()
  expect(await archive.getZxy(13, 4112, 3021)).toBeUndefined()
  expect(await archive.getZxy(13, 4110, 3020)).toBeUndefined()
  expect(await archive.getZxy(13, FIXTURE_FLAT.x + 1, FIXTURE_FLAT.y)).toBeUndefined()
})

test('the Aneto tile has every class and its neighbours are steep', async () => {
  const counts = [0, 0, 0, 0, 0]
  const aneto = await classes(13, 4110, 3021)
  for (const c of aneto) counts[c] = (counts[c] as number) + 1
  // Every class appears, and at least 5% of the tile is 45 degrees or more.
  for (const n of counts) expect(n).toBeGreaterThan(0)
  expect(counts[4] as number).toBeGreaterThan(0.05 * aneto.length)
  for (const x of [4109, 4111]) expect((await classes(13, x, 3021)).some((c) => c === 4)).toBe(true)
})

test('each parent is the steepest 2x2 of every child the fixture holds', async () => {
  for (const steep of FIXTURE_STEEP) {
    let { x, y } = steep
    let child = await classes(13, x, y)
    const size = Math.sqrt(child.length)
    const half = size / 2
    for (let z = 12; z >= PYRAMID_ZOOM; z--) {
      const parent = await classes(z, x >> 1, y >> 1)
      const ox = (x & 1) * half
      const oy = (y & 1) * half
      for (let j = 0; j < half; j++) {
        for (let i = 0; i < half; i++) {
          const a = 2 * j * size + 2 * i
          const steepest = Math.max(
            child[a] as number,
            child[a + 1] as number,
            child[a + size] as number,
            child[a + size + 1] as number,
          )
          if (parent[(oy + j) * size + ox + i] !== steepest)
            throw new Error(`z${z} pixel ${ox + i},${oy + j} is not the steepest of its children`)
        }
      }
      x >>= 1
      y >>= 1
      child = parent
    }
  }
})

test('the Tarbes tile is all class 0', async () => {
  const flat = await classes(FIXTURE_FLAT.z, FIXTURE_FLAT.x, FIXTURE_FLAT.y)
  expect(flat.every((c) => c === 0)).toBe(true)
})

test('the metadata has the keys of a built archive and the README names the source version', async () => {
  const metadata = (await archive.getMetadata()) as Record<string, unknown>
  for (const key of [
    'name',
    'description',
    'attribution',
    'format',
    'baseZoom',
    'pyramidZoom',
    'codeHash',
    'boxes',
    'inputs',
    'sources',
  ])
    expect(metadata, key).toHaveProperty(key)
  const fixture = metadata.fixture as { builtAt: string; sourceEtag: string }
  const text = readFileSync(readme, 'utf8')
  expect(text).toContain('pnpm slope:fixture')
  expect(text).toContain(fixture.builtAt)
  expect(text).toContain(fixture.sourceEtag)
  expect(text).toContain(metadata.codeHash as string)
})

test('committedFixtureClasses reads a tile of the fixture, and nothing for one it lacks', async () => {
  expect(await committedFixtureClasses({ z: 13, x: 4110, y: 3021 })).toEqual(
    await classes(13, 4110, 3021),
  )
  expect(await committedFixtureClasses({ z: 13, x: 4108, y: 3021 })).toBeUndefined()
})
