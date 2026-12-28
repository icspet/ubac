import { hivern } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { type TileId, tileCentreLatitude } from '../slope/core'
import type { ElevationGrid, SideGrids } from '../slope/point'
import { metersPerPixel } from '../slope/slope'
import { grain, paintWinter } from './paint'

const SIZE = 128
/** A tile in the Pyrenees with pixels small enough for the grain, and its eastern neighbour. */
const tile: TileId = { z: 16, x: 32888, y: 24196 }
const east: TileId = { ...tile, x: tile.x + 1 }
/** Ground metres per pixel of a test tile, which is smaller than a real one. */
const CELL = (metersPerPixel(42.63, tile.z) * 512) / SIZE

/** Ground given by its height in metres at (east, south) pixels from the corner of `tile`. */
type Surface = (x: number, y: number) => number
const gridOf = (surface: Surface, dx = 0, dy = 0): ElevationGrid => ({
  size: SIZE,
  at: (x, y) => surface(x + dx * SIZE, y + dy * SIZE),
})
const sidesOf = (surface: Surface, dx = 0): SideGrids => ({
  west: gridOf(surface, dx - 1),
  east: gridOf(surface, dx + 1),
  north: gridOf(surface, dx, -1),
  south: gridOf(surface, dx, 1),
})
const paint = (surface: Surface, at = tile, dx = 0, steep?: (x: number, y: number) => boolean) =>
  paintWinter(at, gridOf(surface, dx), sidesOf(surface, dx), { steep })

/** A plane of `degrees` that falls towards a compass bearing. */
const plane = (degrees: number, towards: number, base = 2500): Surface => {
  const rise = Math.tan((degrees * Math.PI) / 180) * CELL
  const [e, n] = [Math.sin((towards * Math.PI) / 180), Math.cos((towards * Math.PI) / 180)]
  return (x, y) => base - rise * (e * x - n * y)
}
const pixel = (rgba: Uint8ClampedArray, x: number, y: number) =>
  [...rgba.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)] as [number, number, number, number]
const pixels = (rgba: Uint8ClampedArray) =>
  Array.from({ length: SIZE * SIZE }, (_, i) => pixel(rgba, i % SIZE, Math.floor(i / SIZE)))
const light = ([r, g, b]: number[]) => ((r as number) + (g as number) + (b as number)) / 3
const meanLight = (rgba: Uint8ClampedArray) =>
  pixels(rgba).reduce((sum, p) => sum + light(p), 0) / (SIZE * SIZE)
const rgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** A ridge with a gully, steep enough on one side for rock. */
const rough: Surface = (x, y) =>
  2400 + 260 * Math.sin(x / 23) * Math.cos(y / 31) + 30 * Math.sin((x + 2 * y) / 7)

/** The colour that snow has on such a plane, with no rock: from its sun alone. */
const snowOn = (degrees: number, towards: number) => {
  const rad = (d: number) => (d * Math.PI) / 180
  const facing =
    Math.sin(rad(degrees)) * Math.cos(rad(38)) * Math.cos(rad(towards - 135)) +
    Math.cos(rad(degrees)) * Math.sin(rad(38))
  // Level ground round a pixel of a plane: neither a hollow nor a crest.
  const lit = (0.3 + 0.85 * Math.max(0, facing)) * 0.85
  const t = Math.min(1, Math.max(0, (lit - 0.3) / 0.75))
  const [from, to] = [rgbOf(hivern.ombra), rgbOf(hivern.neu)]
  return light(from.map((c, i) => c + ((to[i] as number) - c) * t))
}
describe('the drawn winter map', () => {
  it('has only cool and neutral colours in its token', () => {
    for (const colour of Object.values(hivern)) {
      const [r, g, b] = rgbOf(colour) as [number, number, number]
      expect(r <= g && g <= b, colour).toBe(true)
    }
  })

  it('paints no warm and no green pixel', () => {
    const warm = pixels(paint(rough)).filter(([r, g, b]) => r > g || g > b)
    expect(warm).toEqual([])
  })

  it('lays snow down to a flat valley floor', () => {
    const floor = paint(() => 120)
    for (const [, , b, a] of pixels(floor)) {
      expect(a).toBe(255)
      expect(b).toBeGreaterThan(190)
    }
  })

  it('leaves the sea clear, never white', () => {
    // Mapterhorn gives the sea as 0 m.
    const coast: Surface = (x) => (x < 64 ? 0 : 30)
    const rgba = paint(coast)
    expect(pixel(rgba, 10, 60)).toEqual([0, 0, 0, 0])
    expect(pixel(rgba, 100, 60)[3]).toBe(255)
    expect(pixels(paint(() => 0.4)).every(([, , , a]) => a === 0)).toBe(true)
  })

  it('is brighter towards the sun of the south-east than away from it', () => {
    expect(meanLight(paint(plane(30, 135)))).toBeGreaterThan(meanLight(paint(plane(30, 315))) + 40)
  })

  it('bares rock on very steep ground only', () => {
    const blue = (rgba: Uint8ClampedArray) => pixels(rgba).map(([r, , b]) => b - r)
    // Snow in the shade is far bluer than rock.
    expect(Math.min(...blue(paint(plane(35, 315))))).toBeGreaterThan(45)
    expect(Math.max(...blue(paint(plane(62, 315))))).toBeLessThan(35)
  })

  it('breaks the edge of the rock instead of drawing a line', () => {
    const edge = paint(plane(50, 315))
    expect(new Set(pixels(edge).map(String)).size).toBeGreaterThan(20)
  })

  it('takes the rock from the steep pixels when it is given them', () => {
    const gentle = plane(20, 315)
    const marked = paint(gentle, tile, 0, (x) => x < SIZE / 2)
    const rockless = paint(gentle)
    expect(light(pixel(marked, 10, 60))).toBeLessThan(light(pixel(rockless, 10, 60)) - 20)
    expect(pixel(marked, 100, 60)).toEqual(pixel(rockless, 100, 60))
    // Not marked, and not very steep in the coarse relief either: snow.
    const unmarked = paint(plane(36, 315), tile, 0, () => false)
    expect(Math.min(...pixels(unmarked).map(([r, , b]) => b - r))).toBeGreaterThan(45)
  })

  it('shows rock on every marked pixel, however smooth the relief', () => {
    const everywhere = () => true
    for (const degrees of [0, 20, 35, 50, 62]) {
      const marked = paint(plane(degrees, 315), tile, 0, everywhere)
      const dimmer = pixels(marked).map((p) => snowOn(degrees, 315) - light(p))
      expect(Math.min(...dimmer), `${degrees} degrees`).toBeGreaterThan(20)
    }
  })

  it('draws marked rock as close up where the relief says rock too', () => {
    const steep = paint(plane(62, 315), tile, 0, () => true)
    const near = paint(plane(62, 315))
    expect(meanLight(steep)).toBeCloseTo(meanLight(near), 0)
    // And lighter where it does not.
    const gentle = paint(plane(20, 315), tile, 0, () => true)
    expect(meanLight(gentle)).toBeGreaterThan(meanLight(steep) + 10)
  })

  it('leaves ground with no elevation clear, never white, and what touches it', () => {
    // Terrarium black, what an image has where there is no data.
    const holed: Surface = (x, y) => (x >= 40 && x < 50 && y >= 40 && y < 50 ? -32768 : 1500)
    const rgba = paint(holed)
    expect(pixel(rgba, 45, 45)).toEqual([0, 0, 0, 0])
    expect(pixel(rgba, 39, 45)).toEqual([0, 0, 0, 0])
    expect(pixel(rgba, 37, 45)[3]).toBe(255)
  })

  it('gives the same pixels on every visit', () => {
    expect(paint(rough)).toEqual(paint(rough))
  })

  it('draws the edge of two neighbour tiles without a seam', () => {
    const [left, right] = [paint(rough), paint(rough, east, 1)]
    const step = (a: number[], b: number[]) => Math.abs(light(a) - light(b))
    let inside = 0
    let across = 0
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x + 1 < SIZE; x++) {
        inside += step(pixel(left, x, y), pixel(left, x + 1, y))
      }
      across += step(pixel(left, SIZE - 1, y), pixel(right, 0, y))
    }
    expect(across / SIZE).toBeLessThan((1.3 * inside) / (SIZE * (SIZE - 1)))
  })

  it('reads past its sides: without them the edge is another', () => {
    const alone = paintWinter(tile, gridOf(rough), {})
    const joined = paint(rough)
    const column = (rgba: Uint8ClampedArray) =>
      Array.from({ length: SIZE }, (_, y) => pixel(rgba, SIZE - 1, y))
    expect(column(alone)).not.toEqual(column(joined))
  })
})

describe('forest', () => {
  const surface = plane(20, 135)
  const covered = (trees: number | undefined, steep?: (x: number, y: number) => boolean) =>
    paintWinter(tile, gridOf(surface), sidesOf(surface), { steep, trees: () => trees })

  it('leaves open ground as it was', () => {
    expect(covered(0)).toEqual(paint(surface))
  })

  it('draws trees darker than snow and cool, with a broken edge', () => {
    const forest = covered(1)
    expect(meanLight(forest)).toBeLessThan(meanLight(paint(surface)) - 80)
    expect(pixels(forest).filter(([r, g, b]) => r > g || g > b)).toEqual([])
    const edge = covered(0.5)
    expect(new Set(pixels(edge).map(String)).size).toBeGreaterThan(20)
  })

  it('paints nothing where there is no forest data', () => {
    expect(pixels(covered(undefined)).every(([, , , a]) => a === 0)).toBe(true)
  })

  it('lets the rock of the relief show through the forest', () => {
    const cliff = plane(65, 315)
    const forest = paintWinter(tile, gridOf(cliff), sidesOf(cliff), {
      trees: () => 1,
    })
    expect(Math.abs(meanLight(forest) - meanLight(paint(cliff)))).toBeLessThan(12)
  })

  it('turns what would be snow on a marked pixel into rock, not trees', () => {
    const marked = () => true
    const most = meanLight(paint(plane(62, 135), tile, 0, marked)) + 25
    for (const p of pixels(covered(1, marked))) {
      expect(light(p)).toBeLessThan(most)
    }
    expect(covered(0, marked)).toEqual(paint(surface, tile, 0, marked))
  })

  it.each([45, 46, 50])('never leaves steep ground as snow, with trees (%i)', (degrees) => {
    const face = plane(degrees + 0.01, 315)
    for (const share of [1, 0.5]) {
      const rgba = paintWinter(tile, gridOf(face), sidesOf(face), { trees: () => share })
      expect(meanLight(rgba)).toBeLessThan(meanLight(paint(face)) + 1)
    }
  })
})

describe('very steep ground', () => {
  /** A plane of `degrees` falling towards a bearing, on the pixels of a tile of zoom `z`. */
  const face = (zoom: number, degrees: number, towards: number) => {
    // A tile of 128 px two zooms down has the pixels, and so the noise, of a real tile of `zoom`.
    const z = zoom + 2
    const at = { z, x: tile.x * 2 ** (z - tile.z), y: tile.y * 2 ** (z - tile.z) }
    at.x = Math.floor(at.x)
    at.y = Math.floor(at.y)
    const step = (metersPerPixel(tileCentreLatitude(z, at.y), z) * 512) / SIZE
    const rise = Math.tan((degrees * Math.PI) / 180) * step
    const [e, n] = [Math.sin((towards * Math.PI) / 180), Math.cos((towards * Math.PI) / 180)]
    return (steep?: (x: number, y: number) => boolean) =>
      paint((x, y) => 2500 - rise * (e * x - n * y), at, 0, steep)
  }
  /**
   * How many levels of light the pixel closest to snow is from it. Less the four corners of the
   * tile, whose slope reads a corner that no side tile holds (`groundAround`).
   */
  const clearOfSnow = (rgba: Uint8ClampedArray, degrees: number, towards: number) => {
    const corners = [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1]
    const inner = pixels(rgba).filter((_, i) => !corners.includes(i))
    return Math.min(...inner.map((p) => snowOn(degrees, towards) - light(p)))
  }

  const cases = [13, 14, 15].flatMap((z) =>
    [45, 46, 50, 55].flatMap((degrees) =>
      [
        ['in the sun', 135],
        ['in the shade', 315],
      ].map(([how, towards]) => [z, degrees, how, towards] as [number, number, string, number]),
    ),
  )

  it.each(cases)('shows rock on every pixel, z%i, %i degrees %s', (z, degrees, _, towards) => {
    expect(clearOfSnow(face(z, degrees + 0.01, towards)(), degrees, towards)).toBeGreaterThan(25)
  })

  it('shows rock there too where the classes of far out did not mark it', () => {
    const rgba = face(12, 50, 315)(() => false)
    expect(clearOfSnow(rgba, 50, 315)).toBeGreaterThan(25)
  })

  it('shows rock where the slope of the app says 45, however smooth the relief here', () => {
    const gentle = plane(20, 315)
    const knowing = (degrees: number) =>
      paintWinter(tile, gridOf(gentle), sidesOf(gentle), {
        slopes: new Float32Array(SIZE * SIZE).fill(degrees),
      })
    expect(clearOfSnow(knowing(45), 20, 315)).toBeGreaterThan(25)
    expect(knowing(30)).toEqual(paint(gentle))
  })

  it('comes in under 45 degrees broken up by the noise, not as a line', () => {
    const rocky = pixels(face(14, 43, 315)()).filter((p) => snowOn(43, 315) - light(p) > 20).length
    expect(rocky).toBeGreaterThan(SIZE * SIZE * 0.1)
    expect(rocky).toBeLessThan(SIZE * SIZE * 0.95)
    expect(clearOfSnow(face(14, 35, 315)(), 35, 315)).toBeLessThan(1)
  })
})

describe('ribs on a steep face', () => {
  const at = { z: 15, x: tile.x * 4, y: tile.y * 4 }
  const step = (metersPerPixel(tileCentreLatitude(at.z, at.y), at.z) * 512) / SIZE
  /** A face of 55 degrees to the east, with ribs that run down it. */
  const PERIOD = 32
  const face: Surface = (x, y) =>
    2500 -
    Math.tan((55 * Math.PI) / 180) * step * x +
    4 * step * Math.cos((2 * Math.PI * y) / PERIOD)
  const rows = (offset: number, known = {}) => {
    const painted = pixels(paintWinter(at, gridOf(face), sidesOf(face), known))
    const chosen = painted.filter((_, i) => Math.floor(i / SIZE) % PERIOD === offset)
    return chosen.reduce((sum, p) => sum + light(p), 0) / chosen.length
  }

  it('are darker than the grooves between them, whose slope is the same', () => {
    // The grain and the cover alone make them a fifth darker.
    expect(rows(0) / rows(PERIOD / 2)).toBeLessThan(0.7)
  })

  it('stay lighter than the trees around them in a forest', () => {
    const forest = { trees: () => 1 }
    expect(rows(0, forest) / rows(PERIOD / 2, forest)).toBeGreaterThan(1)
  })
})

describe('steep ground in forest', () => {
  /**
   * The light of rock alone on such a plane at its brightest (`ROCK_GLOW` over the light it
   * gets). Trees are darker than that, so anything lighter has snow in it.
   */
  const rockOn = (degrees: number, towards: number) => {
    const rad = (d: number) => (d * Math.PI) / 180
    const facing =
      Math.sin(rad(degrees)) * Math.cos(rad(38)) * Math.cos(rad(towards - 135)) +
      Math.cos(rad(degrees)) * Math.sin(rad(38))
    const lit = (0.3 + 0.85 * Math.max(0, facing)) * 0.85
    return light(rgbOf(hivern.roca)) * (0.45 + lit)
  }
  /** A forested plane on the pixels of a tile of `zoom`, marked as the classes do under z13. */
  const wooded = (zoom: number, degrees: number, towards: number) => {
    const z = zoom + 2
    const at = {
      z,
      x: Math.floor(tile.x * 2 ** (z - tile.z)),
      y: Math.floor(tile.y * 2 ** (z - tile.z)),
    }
    const step = (metersPerPixel(tileCentreLatitude(z, at.y), z) * 512) / SIZE
    const rise = Math.tan((degrees * Math.PI) / 180) * step
    const [e, n] = [Math.sin((towards * Math.PI) / 180), Math.cos((towards * Math.PI) / 180)]
    const surface: Surface = (x, y) => 2500 - rise * (e * x - n * y)
    return paintWinter(at, gridOf(surface), sidesOf(surface), {
      steep: zoom < 13 ? () => true : undefined,
      trees: () => 1,
    })
  }
  const cases = [11, 13, 15].flatMap((z) =>
    [45, 50].flatMap((degrees) =>
      [
        ['in the sun', 135],
        ['in the shade', 315],
      ].map(([how, towards]) => [z, degrees, how, towards] as [number, number, string, number]),
    ),
  )

  it.each(cases)('has no snow left, z%i, %i degrees %s', (z, degrees, _, towards) => {
    const corners = [0, SIZE - 1, SIZE * (SIZE - 1), SIZE * SIZE - 1]
    const inner = pixels(wooded(z, degrees + 0.01, towards)).filter((_, i) => !corners.includes(i))
    expect(Math.max(...inner.map(light))).toBeLessThan(rockOn(degrees, towards) + 2)
  })
})

describe('the grain', () => {
  const places = Array.from({ length: 4000 }, (_, i) => [71234 + i * 13.7, 5250000 - i * 9.1])

  it('is fixed to the world, so two zooms that resolve it agree', () => {
    for (const [e, n] of places.slice(0, 50) as [number, number][]) {
      expect(grain(e, n, 0.6)).toBe(grain(e, n, 1.2))
    }
  })

  it('swings both ways around nothing', () => {
    const values = places.map(([e, n]) => grain(e as number, n as number, 1))
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    const spread = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length)
    expect(Math.abs(mean)).toBeLessThan(0.1)
    expect(spread).toBeGreaterThan(0.7)
    expect(spread).toBeLessThan(1.3)
  })

  it('fades to its mean where its cells are too small to be seen', () => {
    expect(grain(71234, 5250000, 100)).toBe(0)
  })
})
