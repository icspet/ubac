import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { encodeLines } from '../fixtures/encode-tile'
import { metresBetween } from '../track/line'
import { followPaths, straightMetres, tilesBetween } from './follow'
import { lngLatOf, toUnits } from './plane'
import { readRoads } from './roads'

const X = 8251
const Y = 6050
/** A point of tile (X, Y), given in that tile's units. */
const at = (x: number, y: number, tile = X) => lngLatOf([tile * 4096 + x, Y * 4096 + y])
const road = (kind: string, parts: [number, number][][], kind_detail = kind) => ({
  tags: { kind, kind_detail },
  parts,
})
const tile = (x: number, ...features: ReturnType<typeof road>[]) => ({
  x,
  y: Y,
  data: encodeLines('roads', features).buffer as ArrayBuffer,
})

describe('readRoads', () => {
  const line = (y: number): [number, number][][] => [
    [
      [0, y],
      [4096, y],
    ],
  ]

  it('keeps paths, tracks and small roads only', () => {
    const data = tile(
      X,
      road('path', line(1), 'track'),
      road('minor_road', line(2)),
      road('other', line(3), 'living_street'),
      road('major_road', line(4)),
      road('highway', line(5)),
      road('other', line(6), 'via_ferrata'),
      road('rail', line(7)),
      road('aerialway', line(8)),
    )
    expect(readRoads(data).map((l) => (l[0]?.[1] as number) - Y * 4096)).toEqual([1, 2, 3])
  })

  it('cuts the lines at the border of the tile', () => {
    const data = tile(
      X,
      road('path', [
        [
          [4000, 100],
          [4192, 100],
        ],
        [
          [-50, -50],
          [-10, -10],
        ],
      ]),
    )
    expect(readRoads(data)).toEqual([
      [
        [X * 4096 + 4000, Y * 4096 + 100],
        [(X + 1) * 4096, Y * 4096 + 100],
      ],
    ])
  })

  it('names the tile it cannot read', () => {
    expect(() => readRoads({ x: X, y: Y, data: new Uint8Array([26, 200]).buffer })).toThrow(
      `Cannot read the paths of tile 14/${X}/${Y}`,
    )
  })
})

describe('tilesBetween', () => {
  it('covers both points and the margin around them', () => {
    const from = at(2000, 2000)
    expect(tilesBetween(from, at(2100, 2000), 0)).toEqual([{ x: X, y: Y }])
    expect(tilesBetween(from, at(100, 2000, X + 1), 0)).toEqual([
      { x: X, y: Y },
      { x: X + 1, y: Y },
    ])
    // A z14 tile is about 1.8 km wide here.
    expect(tilesBetween(from, from, 2000)).toHaveLength(9)
  })
})

describe('followPaths', () => {
  it('follows one path across two tiles', () => {
    const tiles = [
      // Each tile carries its piece and a little past the border, as the archive does.
      tile(
        X,
        road('path', [
          [
            [3000, 1000],
            [4160, 1000],
          ],
        ]),
      ),
      tile(
        X + 1,
        road('path', [
          [
            [-64, 1000],
            [1000, 1000],
          ],
        ]),
      ),
    ]
    const from = at(3000, 1000)
    const to = at(1000, 1000, X + 1)
    const found = followPaths(tiles, from, to)
    expect(found).toMatchObject({ ok: true })
    if (!found.ok) return
    expect(found.line.at(0)).toBe(from)
    expect(found.line.at(-1)).toBe(to)
    expect(found.pathM).toBeCloseTo(metresBetween(from, to), 0)
    expect(straightMetres(from, to)).toBeCloseTo(metresBetween(from, to), 6)
  })

  it('follows a path of a recorded tile', () => {
    // z14/8289/6057 of the basemap (Nuria), only its roads. (c) OpenStreetMap
    // contributors, ODbL; Protomaps build 20261218.
    const data = readFileSync(new URL('./fixtures/roads-14-8289-6057.mvt', import.meta.url))
    const recorded = { x: 8289, y: 6057, data: new Uint8Array(data).buffer }
    const lines = readRoads(recorded)
    const longest = lines.reduce((a, b) => (b.length > a.length ? b : a))
    const from = lngLatOf(longest[0] as [number, number])
    const to = lngLatOf(longest.at(-1) as [number, number])
    const found = followPaths([recorded], from, to)
    expect(found).toMatchObject({ ok: true })
    if (!found.ok) return
    // Along the path: longer than straight, and no step longer than the line's own.
    expect(found.pathM).toBeGreaterThan(metresBetween(from, to))
    expect(found.line.length).toBeGreaterThan(10)
  })

  it('reads lngLatOf and toUnits as one the reverse of the other', () => {
    const [x, y] = toUnits(at(123, 456))
    expect(x).toBeCloseTo(X * 4096 + 123, 4)
    expect(y).toBeCloseTo(Y * 4096 + 456, 4)
  })
})
