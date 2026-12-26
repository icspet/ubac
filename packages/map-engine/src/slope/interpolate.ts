/**
 * The ground between the centres of the z13 pixels (spec 005, FR-006 to FR-008). What paints the
 * slope and the filter from z13 up and the point readout all take their figures from here, at the
 * centre of the painted pixel, so the card never names what is not painted under it.
 */
import type { TileId } from './core'
import type { ElevationGrid, SideGrids } from './point'
import { ASPECT_MIN_GRADIENT, ASPECT_MIN_SLOPE, bearingOf, slopeDegreesPadded } from './slope'
import { SLOPE_BASE_ZOOM } from './zooms'

const TILE_SIZE = 512

/** The square of a z13 tile that a tile of z13 or finer covers, in z13 pixels. */
export interface BaseWindow {
  tile: TileId
  x0: number
  y0: number
  size: number
}

export function baseWindow({ z, x, y }: TileId): BaseWindow {
  const scale = 2 ** (z - SLOPE_BASE_ZOOM)
  if (scale < 1) throw new Error(`Zoom ${z} is coarser than the slope data`)
  const size = TILE_SIZE / scale
  return {
    tile: { z: SLOPE_BASE_ZOOM, x: Math.floor(x / scale), y: Math.floor(y / scale) },
    x0: (x % scale) * size,
    y0: (y % scale) * size,
    size,
  }
}

/** Where the centre of pixel `i` of a finer tile falls: whole numbers are centres of z13 pixels. */
export const onBase = (start: number, size: number, i: number) =>
  start + ((i + 0.5) * size) / TILE_SIZE - 0.5

/**
 * Elevations of a tile and just past its border, from the side neighbours exactly as `padElevation`
 * fills the ring of a class tile: a corner reads the side neighbour next to it, and where there is
 * none the edge pixel of the tile repeats.
 */
export function groundAround(centre: ElevationGrid, sides: SideGrids) {
  const size = centre.size
  for (const [name, side] of Object.entries(sides)) {
    if (side && side.size !== size) {
      throw new Error(`Side grid ${name} is ${side.size}x${side.size}, expected ${size}x${size}`)
    }
  }
  const clamp = (v: number) => Math.min(size - 1, Math.max(0, v))
  const wrap = (v: number) => ((v % size) + size) % size
  return (x: number, y: number): number => {
    const dx = x < 0 ? -1 : x >= size ? 1 : 0
    const dy = y < 0 ? -1 : y >= size ? 1 : 0
    if (!dx && !dy) return centre.at(x, y)
    // The diagonal tiles are never read: the class tiles fill their corner from a side tile.
    const beside = dx ? (dx < 0 ? sides.west : sides.east) : undefined
    const above = dy ? (dy < 0 ? sides.north : sides.south) : undefined
    if (dx && dy) {
      if (beside) return beside.at(wrap(x), clamp(y))
      if (above) return above.at(clamp(x), wrap(y))
    } else {
      const side = beside ?? above
      if (side) return side.at(wrap(x), wrap(y))
    }
    return centre.at(clamp(x), clamp(y))
  }
}

/** Slope of the `width` x `height` pixels from (`x0`, `y0`), which can start outside the tile. */
export function slopeBlock(
  ground: (x: number, y: number) => number,
  [x0, y0, width, height]: readonly [number, number, number, number],
  cellSize: number,
  aspect?: Float32Array,
  downhill?: Float32Array,
): Float32Array {
  const stride = width + 2
  const padded = new Float32Array(stride * (height + 2))
  for (let y = 0; y < height + 2; y++) {
    for (let x = 0; x < stride; x++) padded[y * stride + x] = ground(x0 - 1 + x, y0 - 1 + y)
  }
  return slopeDegreesPadded(padded, width, height, cellSize, aspect, downhill)
}

const NEIGHBOURS = {
  north: [0, -1],
  south: [0, 1],
  west: [-1, 0],
  east: [1, 0],
  northWest: [-1, -1],
  northEast: [1, -1],
  southWest: [-1, 1],
  southEast: [1, 1],
} satisfies Record<string, readonly [number, number]>
export type Neighbour = keyof typeof NEIGHBOURS
const NEIGHBOUR_NAMES = Object.keys(NEIGHBOURS) as Neighbour[]
export const neighbourOffset = (name: Neighbour): readonly [number, number] => NEIGHBOURS[name]

/** The eight tiles around one. A missing one does not exist: one that failed is never left out. */
export type AroundGrids = Partial<Record<Neighbour, ElevationGrid | undefined>>

/** The ground at one z13 pixel. `east` and `north` are its downhill gradient, rise over run. */
export interface GroundPixel {
  elevation: number
  slope: number
  east: number
  north: number
}

/**
 * Any pixel of a tile or just past its border, each as its own tile gives it: at a
 * corner, taken from the tile in the middle, the ones past it would come out gentler than they are.
 * Past a side with no tile the edge pixel answers, for the same reason.
 */
export function pixelAround(centre: ElevationGrid, around: AroundGrids, cellSize: number) {
  const size = centre.size
  const gridAt = (dx: number, dy: number) => {
    if (dx === 0 && dy === 0) return centre
    const name = NEIGHBOUR_NAMES.find((n) => NEIGHBOURS[n][0] === dx && NEIGHBOURS[n][1] === dy)
    return name && around[name]
  }
  const grounds = new Map<string, ReturnType<typeof groundAround>>()
  /** The ground as the tile at (`dx`, `dy`) sees it. */
  const groundOf = (grid: ElevationGrid, dx: number, dy: number) => {
    const key = `${dx} ${dy}`
    let ground = grounds.get(key)
    if (!ground) {
      ground = groundAround(grid, {
        north: gridAt(dx, dy - 1),
        south: gridAt(dx, dy + 1),
        west: gridAt(dx - 1, dy),
        east: gridAt(dx + 1, dy),
      })
      grounds.set(key, ground)
    }
    return ground
  }
  const side = (v: number) => (v < 0 ? -1 : v >= size ? 1 : 0)
  const inside = (v: number) => Math.min(size - 1, Math.max(0, v))
  const read = (ground: (x: number, y: number) => number, x: number, y: number): GroundPixel => {
    const downhill = new Float32Array(2)
    const [slope] = slopeBlock(ground, [x, y, 1, 1], cellSize, undefined, downhill)
    const [east, north] = downhill
    return {
      elevation: ground(x, y),
      slope: slope as number,
      east: east as number,
      north: north as number,
    }
  }
  const find = (x: number, y: number): GroundPixel => {
    for (const [i, j] of [
      [x, y],
      [x, inside(y)],
      [inside(x), y],
    ] as const) {
      const [dx, dy] = [side(i), side(j)]
      const grid = gridAt(dx, dy)
      if (grid) return read(groundOf(grid, dx, dy), i - dx * size, j - dy * size)
    }
    return read(groundOf(centre, 0, 0), inside(x), inside(y))
  }
  // Each pixel is asked for once per figure and per painted pixel around it.
  const found = new Map<string, GroundPixel>()
  return (x: number, y: number): GroundPixel => {
    const key = `${x} ${y}`
    let pixel = found.get(key)
    if (!pixel) {
      pixel = find(x, y)
      found.set(key, pixel)
    }
    return pixel
  }
}

/** Bilinear between the four pixels around (`x`, `y`), never past the least or the greatest. */
export function bilinear(valueAt: (x: number, y: number) => number, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - i, y - j]
  const along = (row: number) => {
    const from = valueAt(i, row)
    return fx === 0 ? from : from + (valueAt(i + 1, row) - from) * fx
  }
  const from = along(j)
  return fy === 0 ? from : from + (along(j + 1) - from) * fy
}

/**
 * The ground at (`x`, `y`): elevation and slope are interpolated, and the aspect is the bearing of
 * the interpolated gradient, as bearings cannot be averaged across north. There is none on flat
 * ground: under the slope, or where the gradients around cancel out.
 */
export function groundBetween(
  pixelAt: (x: number, y: number) => GroundPixel,
  x: number,
  y: number,
) {
  const value = (figure: keyof GroundPixel) => bilinear((i, j) => pixelAt(i, j)[figure], x, y)
  const slope = value('slope')
  const [east, north] = [value('east'), value('north')]
  const faces = slope >= ASPECT_MIN_SLOPE && Math.hypot(east, north) >= ASPECT_MIN_GRADIENT
  return {
    elevation: value('elevation'),
    slope,
    aspect: faces ? bearingOf(east, north) : Number.NaN,
  }
}

/**
 * The neighbours whose elevations the slope of the pixels from (`x0`, `y0`) to (`x1`, `y1`) needs,
 * with one pixel more on each side for its window. Within the tile, its corners do without the
 * diagonal ones, as the class tiles do.
 */
export function neighboursFor(x0: number, y0: number, x1: number, y1: number): Neighbour[] {
  /** How far past the side towards `d` the pixels go: 0 is touching it. */
  const past = (d: number, first: number, last: number) =>
    d === 0 ? Number.POSITIVE_INFINITY : d < 0 ? -first : last - (TILE_SIZE - 1)
  return NEIGHBOUR_NAMES.filter((name) => {
    const [dx, dy] = NEIGHBOURS[name]
    const [h, v] = [past(dx, x0, x1), past(dy, y0, y1)]
    return h >= 0 && v >= 0 && (h > 0 || v > 0)
  })
}
