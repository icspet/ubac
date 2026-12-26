/**
 * The slope between the centres of the z13 pixels (spec 005, FR-006 to FR-008). What paints the
 * slope from z13 up and the point readout both take their degrees from here, at the centre of the
 * painted pixel, so the card never names a class that is not the one under it.
 */
import type { TileId } from './core'
import type { ElevationGrid, SideGrids } from './point'
import { slopeDegreesPadded } from './slope'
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
): Float32Array {
  const stride = width + 2
  const padded = new Float32Array(stride * (height + 2))
  for (let y = 0; y < height + 2; y++) {
    for (let x = 0; x < stride; x++) padded[y * stride + x] = ground(x0 - 1 + x, y0 - 1 + y)
  }
  return slopeDegreesPadded(padded, width, height, cellSize, aspect)
}

/**
 * Bilinear between the four pixels around (`x`, `y`), never past the least or the greatest of them.
 * Past a side with no tile the edge pixel answers: its elevations repeat there, and the slope they
 * give would pull steep ground down.
 */
export function slopeBetween(
  slopeAt: (x: number, y: number) => number,
  size: number,
  sides: SideGrids,
  x: number,
  y: number,
): number {
  const [left, right] = [sides.west ? -1 : 0, sides.east ? size : size - 1]
  const [top, bottom] = [sides.north ? -1 : 0, sides.south ? size : size - 1]
  const column = (v: number) => Math.min(right, Math.max(left, v))
  const row = (v: number) => Math.min(bottom, Math.max(top, v))
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - i, y - j]
  const along = (line: number) => {
    const from = slopeAt(column(i), row(line))
    return fx === 0 ? from : from + (slopeAt(column(i + 1), row(line)) - from) * fx
  }
  const from = along(j)
  return fy === 0 ? from : from + (along(j + 1) - from) * fy
}

export type Side = 'north' | 'south' | 'west' | 'east'
const SIDES: Record<Side, readonly [number, number]> = {
  north: [0, -1],
  south: [0, 1],
  west: [-1, 0],
  east: [1, 0],
}
const SIDE_NAMES = Object.keys(SIDES) as Side[]
export const sideOffset = (side: Side) => SIDES[side]

/** The side neighbours whose elevations the pixels from (`x0`, `y0`) to (`x1`, `y1`) need. */
export function sidesFor(x0: number, y0: number, x1: number, y1: number): Side[] {
  const last = TILE_SIZE - 1
  // One pixel more on each side for the window of the slope.
  const needs = { north: y0 < 1, south: y1 > last - 1, west: x0 < 1, east: x1 > last - 1 }
  return SIDE_NAMES.filter((side) => needs[side])
}
