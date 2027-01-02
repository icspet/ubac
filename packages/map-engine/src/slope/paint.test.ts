import { describe, expect, it, vi } from 'vitest'
import { UNKNOWN_COLOUR } from '../unknown/colour'
import { gradedColour, gradeEnds, type SlopeClass, slopeClass, slopeColor } from './classify'
import type { DecodedImage, TileId } from './core'
import type { DemData } from './dem-source'
import { type AroundGrids, baseWindow, neighboursFor } from './interpolate'
import { closeUpSlope, paintSlope } from './paint'
import { createPointReader, type ElevationGrid, lngLatToTilePixel, readPixel } from './point'

const SIZE = 512
const BASE: TileId = { z: 13, x: 4110, y: 3021 }
const CELL = 7

/** Broken ground that goes on across the tiles, as elevations of a tile (`tx`, `ty`) away. */
const height = (x: number, y: number) =>
  2500 + 40 * Math.sin(x / 9) * Math.cos(y / 13) + 5 * Math.sin(x * 1.9 + y) + 3.2 * x - 2 * y
const rough = (tx = 0, ty = 0): ElevationGrid => ({
  size: SIZE,
  at: (x, y) => Math.fround(height(x + tx * SIZE, y + ty * SIZE)),
})
type Tiles = (tx?: number, ty?: number) => ElevationGrid
const around = (tx = 0, ty = 0, tiles: Tiles = rough): AroundGrids => ({
  north: tiles(tx, ty - 1),
  south: tiles(tx, ty + 1),
  west: tiles(tx - 1, ty),
  east: tiles(tx + 1, ty),
  northWest: tiles(tx - 1, ty - 1),
  northEast: tiles(tx + 1, ty - 1),
  southWest: tiles(tx - 1, ty + 1),
  southEast: tiles(tx + 1, ty + 1),
})
const child = (z: number, dx: number, dy: number): TileId => ({
  z,
  x: BASE.x * 2 ** (z - 13) + dx,
  y: BASE.y * 2 ** (z - 13) + dy,
})

describe('the slope from z13 up', () => {
  it('is that of today at the centre of every z13 pixel', () => {
    const slope = closeUpSlope(BASE, rough(), around(), CELL)
    for (let y = 0; y < SIZE; y += 7) {
      for (const x of [0, 1, 250, 510, 511]) {
        expect(slope[y * SIZE + x]).toBe(readPixel(rough(), around(), x, y, CELL).slope)
      }
    }
  })

  it('is between the least and the greatest of the four pixels around it, or on them', () => {
    const tile = child(15, 1, 2)
    const { x0, y0 } = baseWindow(tile)
    const slope = closeUpSlope(tile, rough(), around(), CELL)
    const pixel = (x: number, y: number) => readPixel(rough(), around(), x, y, CELL).slope
    for (let j = 0; j < SIZE; j += 5) {
      for (let i = 0; i < SIZE; i += 37) {
        const x = Math.floor(x0 + (i + 0.5) / 4 - 0.5)
        const y = Math.floor(y0 + (j + 0.5) / 4 - 0.5)
        const four = [pixel(x, y), pixel(x + 1, y), pixel(x, y + 1), pixel(x + 1, y + 1)]
        const at = slope[j * SIZE + i] as number
        // Stored as Float32.
        expect(at).toBeGreaterThanOrEqual(Math.min(...four) - 1e-5)
        expect(at).toBeLessThanOrEqual(Math.max(...four) + 1e-5)
        if (four.every((s) => s >= 45)) expect(slopeClass(at)).toBe(45)
      }
    }
  })

  it('goes on across the border of a z13 tile', () => {
    const west = closeUpSlope(child(15, 3, 1), rough(), around(), CELL)
    const east = closeUpSlope(child(15, 4, 1), rough(1), around(1), CELL)
    const step = (a: number, b: number) => Math.abs(a - b)
    let inside = 0
    let across = 0
    for (let j = 0; j < SIZE; j++) {
      const row = j * SIZE
      inside = Math.max(inside, step(west[row + 510] as number, west[row + 511] as number))
      across = Math.max(across, step(west[row + 511] as number, east[row] as number))
    }
    expect(across).toBeLessThan(inside * 1.5)
  })

  it('keeps the degrees of a steep face one pixel wide at its centre', () => {
    // Flat, 15 m up in one pixel, and flat again: the two pixels beside the step are the steep ones.
    const face: ElevationGrid = { size: SIZE, at: (x) => (x < 64 ? 1000 : 1015) }
    const slope = closeUpSlope(child(14, 0, 0), face, {}, CELL)
    const steepest = readPixel(face, {}, 64, 10, CELL).slope
    expect(steepest).toBeGreaterThan(45)
    // Between the two, where nothing is lost.
    expect(slope[20 * SIZE + 128]).toBeCloseTo(steepest, 4)
  })

  it('repeats the last slope past a side with no tile, and not a flatter one', () => {
    const plane: ElevationGrid = { size: SIZE, at: (x) => 1000 + 8 * x }
    const slope = closeUpSlope(child(15, 0, 0), plane, {}, CELL)
    expect(slope[0]).toBe(readPixel(plane, {}, 0, 0, CELL).slope)
  })

  it.each([
    ['50° to the south', 0, 1.19],
    ['36° to the south', 0, 0.7265],
    ['47° to the south-east', 0.76, 0.76],
    ['47° to the south-west', -0.76, 0.76],
  ])('is not gentler at the corners than the pixels around them: %s', (_, east, south) => {
    const plane: Tiles = (tx = 0, ty = 0) => ({
      size: SIZE,
      at: (x, y) => 3000 - CELL * (east * (x + tx * SIZE) + south * (y + ty * SIZE)),
    })
    /** The slope a pixel has in its own tile. */
    const own = (x: number, y: number) => {
      const [tx, ty] = [Math.floor(x / SIZE), Math.floor(y / SIZE)]
      return readPixel(plane(tx, ty), around(tx, ty, plane), x - tx * SIZE, y - ty * SIZE, CELL)
        .slope
    }
    for (const z of [14, 15]) {
      const last = 2 ** (z - 13) - 1
      for (const [cx, cy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const tile = child(z, cx * last, cy * last)
        const slope = closeUpSlope(tile, plane(), around(0, 0, plane), CELL)
        // The four z13 pixels around that corner.
        const [x, y] = [cx * SIZE - 1, cy * SIZE - 1]
        const four = [own(x, y), own(x + 1, y), own(x, y + 1), own(x + 1, y + 1)]
        const at = slope[cy * (SIZE - 1) * SIZE + cx * (SIZE - 1)] as number
        expect(at).toBeGreaterThanOrEqual(Math.min(...four) - 1e-3)
      }
    }
  })

  it('asks only for the neighbours it needs', () => {
    // A z13 tile, whose corners do without the diagonal ones, as in the archives.
    expect(neighboursFor(0, 0, 511, 511)).toEqual(['north', 'south', 'west', 'east'])
    expect(neighboursFor(127, 128, 256, 256)).toEqual([])
    expect(neighboursFor(-1, 127, 128, 256)).toEqual(['west'])
    expect(neighboursFor(383, 383, 511, 510)).toEqual(['east'])
    expect(neighboursFor(-1, -1, 128, 128)).toEqual(['north', 'west', 'northWest'])
    // The window of the pixel past the side reaches the diagonal tile.
    expect(neighboursFor(511, 0, 512, 1)).toEqual(['north', 'east', 'northEast'])
  })
})

describe('the card and the colour (SC-002)', () => {
  /** The tiles as the reader gets them: the name of a tile, decoded into the ground above. */
  const encode = (tx: number, ty: number): DecodedImage => {
    const grid = rough(tx, ty)
    const data = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = Math.round((grid.at(x, y) + 32768) * 256)
        data.set([(v >> 16) & 255, (v >> 8) & 255, v & 255, 255], (y * SIZE + x) * 4)
      }
    }
    return { data, width: SIZE, height: SIZE }
  }

  it('name the same class at every zoom that is painted from degrees', async () => {
    const images = new Map<ArrayBuffer, DecodedImage>()
    const tiles = new Map<string, ArrayBuffer>()
    for (const [dx, dy] of [
      [0, 0],
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const bytes = new ArrayBuffer(1)
      images.set(bytes, encode(dx, dy))
      tiles.set(`${BASE.x + dx}/${BASE.y + dy}`, bytes)
    }
    const image = (dx: number, dy: number) =>
      images.get(tiles.get(`${BASE.x + dx}/${BASE.y + dy}`) as ArrayBuffer) as DecodedImage
    const read = createPointReader({
      dem: {
        getDemData: vi.fn(async (t: TileId): Promise<DemData | undefined> => {
          const data = tiles.get(`${t.x}/${t.y}`)
          return data && { source: 'regional', dataZoom: 13, data }
        }),
      },
      decodeImage: async (bytes) => images.get(bytes) as DecodedImage,
    })
    const { imageGrid } = await import('./point')
    const { metersPerPixel } = await import('./slope')
    const { tileCentreLatitude } = await import('./core')
    const cell = metersPerPixel(tileCentreLatitude(13, BASE.y), 13)
    const sides = {
      north: imageGrid(image(0, -1)),
      south: imageGrid(image(0, 1)),
      west: imageGrid(image(-1, 0)),
      east: imageGrid(image(1, 0)),
      northWest: imageGrid(image(-1, -1)),
      northEast: imageGrid(image(1, -1)),
      southWest: imageGrid(image(-1, 1)),
      southEast: imageGrid(image(1, 1)),
    }
    const classes = new Set<SlopeClass | null>()
    for (const z of [13, 14, 15]) {
      const last = 2 ** (z - 13) - 1
      // The corners of the z13 tile, where the neighbours come in.
      for (const [dx, dy] of new Set([
        [0, 0],
        [last, last],
      ])) {
        const tile = child(z, dx as number, dy as number)
        const painted = closeUpSlope(tile, imageGrid(image(0, 0)), sides, cell)
        for (let n = 0; n < 120; n++) {
          const [i, j] = [(n * 97) % SIZE, n < 20 ? 0 : n > 100 ? 511 : (n * 61) % SIZE]
          const world = 2 ** z
          // Anywhere in the pixel, not at its centre.
          const [fx, fy] = [(n % 7) / 8 + 0.1, (n % 5) / 6 + 0.1]
          const lng = ((tile.x + (i + fx) / SIZE) / world) * 360 - 180
          const north = Math.PI * (1 - (2 * (tile.y + (j + fy) / SIZE)) / world)
          const lat = (Math.atan(Math.sinh(north)) * 180) / Math.PI
          // The card reads the place as it is written, some metre away.
          const [la, ln] = [Number(lat.toFixed(5)), Number(lng.toFixed(5))]
          const at = lngLatToTilePixel(ln, la, z)
          if (at?.tile.x !== tile.x || at.tile.y !== tile.y) continue
          const answer = await read(lng, lat, undefined, z)
          if (!answer || answer === 'failed') throw new Error('no reading')
          const under = painted[at.py * SIZE + at.px] as number
          expect(answer.slope).toBeCloseTo(under, 4)
          expect(slopeClass(answer.slope as number)).toBe(slopeClass(under))
          classes.add(slopeClass(under))
        }
      }
    }
    expect(classes.size).toBe(5)
  })
})

describe('the colours', () => {
  const lab = (c: readonly number[]) => {
    const [r, g, b] = c.map((v) => {
      const s = (v as number) / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ] as const
  }
  // Machado, Oliveira and Fernandes (2009), full severity.
  const eyes = {
    typical: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protanopia: [
      0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
    ],
    deuteranopia: [
      0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
    ],
    tritanopia: [
      1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
    ],
  }
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const coded = (v: number) => {
    const c = Math.min(1, Math.max(0, v))
    return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
  }
  const seen = (c: readonly number[], m: number[]) => {
    const l = c.slice(0, 3).map((v) => linear(v / 255))
    return [0, 1, 2].map((r) =>
      coded(l.reduce((sum, v, i) => sum + v * (m[r * 3 + i] as number), 0)),
    )
  }
  const apart = (a: readonly number[], b: readonly number[], m: number[]) =>
    Math.hypot(...lab(seen(a, m)).map((v, i) => v - (lab(seen(b, m))[i] as number)))

  it.each(Object.entries(eyes))(
    'jump clearly more at a threshold than inside a class: %s',
    (_, m) => {
      for (const [low, high] of [
        [30, 35],
        [35, 40],
        [40, 45],
      ] as const) {
        const inside = apart(gradedColour(low), gradedColour(high - 0.001), m)
        const jump = apart(gradedColour(high - 0.001), gradedColour(high), m)
        expect(jump).toBeGreaterThan(inside * 1.4)
      }
    },
  )

  it.each(Object.entries(eyes))(
    'stay apart from each other and from ground with no data, and get darker: %s',
    (_, m) => {
      const classes = ([30, 35, 40, 45] as const).map((cls) => slopeColor(cls))
      const all = [
        ...classes,
        [1, 3, 5].map((i) => Number.parseInt(UNKNOWN_COLOUR.slice(i, i + 2), 16)),
      ]
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) expect(apart(a, b, m)).toBeGreaterThan(0.1)
      }
      const light = classes.map((colour) => lab(seen(colour, m))[0])
      expect(light).toEqual([...light].sort((a, b) => b - a))
    },
  )

  it('start each class with its token, are opaque, and leave out what is under 30°', () => {
    for (const cls of [30, 35, 40, 45] as const) expect(gradedColour(cls)).toEqual(slopeColor(cls))
    expect(gradedColour(72)).toEqual(slopeColor(45))
    expect(gradedColour(29.999)[3]).toBe(0)
    expect(gradedColour(Number.NaN)[3]).toBe(0)
  })

  it('paint each pixel with the colour of its slope, and take other colours', () => {
    const slope = new Float32Array([10, 32.5, 44.9, 60])
    const pixels = paintSlope(slope)
    for (const [i, s] of slope.entries())
      expect([...pixels.slice(i * 4, i * 4 + 4)]).toEqual([...gradedColour(s)])
    const other = { 30: '#111111', 35: '#222222', 40: '#333333', 45: '#444444' }
    expect([...paintSlope(slope, other).slice(12, 15)]).toEqual([0x44, 0x44, 0x44])
    expect(gradeEnds(other)[45][0]).toEqual([0x44, 0x44, 0x44, 255])
  })
})
