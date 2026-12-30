import type { Layer } from '@ubac/map-engine/mvt-read'
import { describe, expect, test } from 'vitest'
import { type Border, type BorderCount, bordersOf, countBorders, walk } from './source-borders'

const SIZE = 256

/** A steep face with bumps, and a step where `inside` is true. */
function heights(step: number, inside: (x: number, y: number) => boolean) {
  const out = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const ground = 2000 + 6 * x - 4 * y + 30 * Math.sin(y / 11) + 20 * Math.cos(x / 13)
      out[y * SIZE + x] = ground + (inside(x + 0.5, y + 0.5) ? step : 0)
    }
  }
  return out
}

/** A border that is not along the pixels. */
const slanted: Border = {
  source: 'one',
  line: [
    [60, 0],
    [160, 256],
  ],
}
const under =
  (shift = 0) =>
  (x: number, y: number) =>
    x < 60 + (100 * y) / 256 + shift
const place = ([lon, lat]: [number, number]) => ({ lon, lat })
const measured = (map: Float32Array, border = slanted) => {
  const count: BorderCount = { sources: {}, seams: [] }
  countBorders(count, map, SIZE, [border], 0.73, place)
  return count
}

describe('the step along the outline of a model', () => {
  test('is none on continuous ground', () => {
    const { sources, seams } = measured(heights(0, () => false))
    expect(seams).toEqual([])
    expect(sources.one).toMatchObject({ stretches: 4, seams: 0, controlled: 4, control: 0 })
    expect(sources.one?.worst).toBeLessThan(0.4)
  })

  test('is none where the outline is a crest, as many frontiers are', () => {
    const crest = new Float32Array(SIZE * SIZE)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        crest[y * SIZE + x] = 3000 - 7 * Math.abs(x + 0.5 - 60 - (100 * (y + 0.5)) / 256)
      }
    }
    expect(measured(crest).seams).toEqual([])
  })

  test('is found where the outline is, and not beside it', () => {
    const { sources, seams } = measured(heights(5, under()))
    expect(sources.one).toMatchObject({ stretches: 4, seams: 4, control: 0 })
    for (const { step } of seams) {
      expect(Math.abs(step)).toBeGreaterThan(2)
      expect(Math.abs(step)).toBeLessThan(6)
    }
  })

  test('is whole wherever in a pixel the outline falls', () => {
    const map = heights(5, (x) => x < 60)
    for (const at of [60, 60.25, 60.5, 60.75]) {
      const line: Border['line'] = [
        [at, 0],
        [at, 256],
      ]
      const { seams } = measured(map, { source: 'one', line })
      expect(seams, `outline at ${at}`).toHaveLength(4)
      for (const { step } of seams) expect(Math.abs(step), `outline at ${at}`).toBeCloseTo(5, 0)
    }
  })

  test('is found where the models are joined some pixels from the outline', () => {
    expect(measured(heights(5, under(5))).seams).toHaveLength(4)
  })
})

test('a line has a point per pixel, whatever its corners', () => {
  const points = walk([
    [0, 0],
    [10.5, 0],
    [10.5, 10],
  ])
  expect(points).toHaveLength(21)
  expect(points[11]?.at).toEqual([10.5, 0.5])
})

test('leaves out the sides where the tile cut the outline', () => {
  const ring: [number, number][] = [
    [-64, -64],
    [2048, -64],
    [2048, 4160],
    [-64, 4160],
  ]
  const layers: Layer[] = [
    {
      name: 'coverage',
      extent: 4096,
      features: [{ tags: { source: 'one' }, geometry: () => [ring] }],
    },
  ]
  expect(bordersOf(layers, 512)).toEqual([
    {
      source: 'one',
      line: [
        [256, -8],
        [256, 520],
      ],
    },
  ])
})
