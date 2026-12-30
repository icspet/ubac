import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DecodedImage } from '@ubac/map-engine/slope'
import { afterEach, describe, expect, test } from 'vitest'
import { terrarium } from '../../map-engine/src/slope/plane-fixture'
import { createCacheReader } from './cache-reader'
import type { DemImage } from './dem-reader'
import { tileBbox } from './regions'
import {
  countSeams,
  edgesOf,
  INSIDE,
  PARTS,
  type SeamCount,
  seamStep,
  stepOf,
  stepsBetween,
} from './seams'

const SIZE = 64
const CELL = 7

/** A tile whose ground is `height(x, y)`, in pixels counted from its north west corner. */
function tile(
  height: (x: number, y: number) => number,
  source: DemImage['source'] = 'regional',
): DemImage {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) data.set([...terrarium(height(x, y)), 255], (y * SIZE + x) * 4)
  }
  return { image: { data, width: SIZE, height: SIZE }, source }
}

/** A steep face that goes on from one tile to the next, with a ridge across it. */
const ground = (x: number, y: number) => 2000 + 5 * x - 3 * y + 40 * Math.sin(y / 9)

describe('the step across a border', () => {
  const west = edgesOf(tile(ground))

  test('is none where the ground goes on, however steep', () => {
    const east = edgesOf(tile((x, y) => ground(x + SIZE, y)))
    for (const step of stepsBetween(west.east, east.west)) expect(Math.abs(step)).toBeLessThan(0.05)
  })

  test('is the known one, with its sign, on the stretch that has it', () => {
    const east = edgesOf(tile((x, y) => ground(x + SIZE, y) + (y < SIZE / PARTS ? -6 : 0)))
    const [first, ...rest] = stepsBetween(west.east, east.west)
    expect(first).toBeCloseTo(-6, 1)
    for (const step of rest) expect(Math.abs(step)).toBeLessThan(0.05)
  })

  test('is not a crest along it, wherever in the pixel it is', () => {
    for (const top of [-1, -0.5, 0, 0.5, 1]) {
      const crest = (x: number, y: number) => 3000 - 7 * Math.abs(x + 0.5 - SIZE - top) + y
      const [a, b] = [edgesOf(tile(crest)), edgesOf(tile((x, y) => crest(x + SIZE, y)))]
      for (const step of stepsBetween(a.east, b.west)) expect(Math.abs(step)).toBeLessThan(0.05)
    }
  })

  test('is unknown when a side is', () => {
    expect(stepOf(Number.NaN, 0, 5, 5)).toBeNaN()
    expect(stepOf(0, 0, 5, Number.NaN)).toBeNaN()
  })

  test('is not a cliff that crosses it', () => {
    const cliff = (x: number, y: number) => ground(x, y) + (y >= 20 ? 80 : 0)
    const [a, b] = [edgesOf(tile(cliff)), edgesOf(tile((x, y) => cliff(x + SIZE, y)))]
    for (const step of stepsBetween(a.east, b.west)) expect(Math.abs(step)).toBeLessThan(0.05)
  })
})

describe('the count', () => {
  const at = { z: 13, x: 4110, y: 3021 }
  const none = (): SeamCount => ({ kinds: {}, seams: [] })

  test('finds nothing on continuous ground', () => {
    const count = none()
    const neighbours = {
      east: edgesOf(tile((x, y) => ground(x + SIZE, y))),
      south: edgesOf(tile((x, y) => ground(x, y + SIZE))),
    }
    countSeams(count, at, edgesOf(tile(ground)), neighbours, CELL)
    expect(count.seams).toEqual([])
    expect(count.kinds['regional | regional']).toMatchObject({ stretches: 2 * PARTS, seams: 0 })
    expect(count.kinds[INSIDE]).toMatchObject({ stretches: 2 * PARTS, seams: 0 })
  })

  test('says where a step is and which sources meet there', () => {
    const count = none()
    const south = edgesOf(tile((x, y) => ground(x, y + SIZE) + 4, 'planet-overscaled'))
    countSeams(count, at, edgesOf(tile(ground)), { south }, CELL)
    expect(count.seams).toHaveLength(PARTS)
    const [seam] = count.seams
    expect(seam?.between).toBe('planet-overscaled | regional')
    expect(seam?.step).toBeCloseTo(4, 0)
    // The south side of 13/4110/3021.
    const box = tileBbox(at.z, at.x, at.y)
    expect(seam?.lat).toBe(box.south)
    expect(seam?.lon).toBeCloseTo(box.west + (box.east - box.west) / 16, 6)
  })

  test('counts from the step that turns a slope by 3 degrees', () => {
    const with_ = (step: number) => {
      const count = none()
      const east = edgesOf(tile((x, y) => ground(x + SIZE, y) + step))
      countSeams(count, at, edgesOf(tile(ground)), { east }, CELL)
      return count.seams.length
    }
    expect(seamStep(CELL)).toBeCloseTo(0.73, 2)
    expect(with_(0.65)).toBe(0)
    expect(with_(0.8)).toBe(PARTS)
  })
})

describe('the reader of the cache', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ubac-seams-'))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const image: DecodedImage = tile(ground).image

  test('reads what is there and refuses what was never read', async () => {
    const column = join(dir, '6-32-23', '13', '4110')
    mkdirSync(column, { recursive: true })
    writeFileSync(join(column, '3021.tile'), 'x')
    const reader = createCacheReader(dir, async () => image)
    expect(await reader.get({ z: 13, x: 4110, y: 3021 })).toEqual({ image, source: 'regional' })
    await expect(reader.get({ z: 13, x: 4110, y: 3022 })).rejects.toThrow('not in the cache')
  })
})
