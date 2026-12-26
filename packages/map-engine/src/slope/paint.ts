/** Paints a slope tile of z13 to z15 from the z13 elevation (spec 005, FR-006 to FR-009). */
import { gradedColour, gradeEnds } from './classify'
import type { TileId } from './core'
import {
  type AroundGrids,
  baseWindow,
  groundAround,
  type Neighbour,
  neighboursFor,
  onBase,
  slopeAround,
  slopeBetween,
  slopeBlock,
} from './interpolate'
import type { Risc } from './palette'
import type { ElevationGrid } from './point'

const TILE_SIZE = 512

/** The slope of every pixel of a tile of z13 or finer, row by row. `centre` is its z13 tile. */
export function closeUpSlope(
  tile: TileId,
  centre: ElevationGrid,
  around: AroundGrids,
  cellSize: number,
): Float32Array {
  const { x0, y0, size } = baseWindow(tile)
  const inside = slopeBlock(groundAround(centre, around), [x0, y0, size, size], cellSize)
  // At z13 the value is the pixel's own.
  if (size === TILE_SIZE) return inside
  // One pixel more on each side, to interpolate up to the border.
  const width = size + 2
  const block = new Float32Array(width * width)
  const slopeOf = slopeAround(centre, around, cellSize)
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const edge = i === 0 || j === 0 || i > size || j > size
      block[j * width + i] = edge
        ? slopeOf(x0 + i - 1, y0 + j - 1)
        : (inside[(j - 1) * size + i - 1] as number)
    }
  }
  const slopeAt = (x: number, y: number) => block[(y - y0 + 1) * width + x - x0 + 1] as number
  const out = new Float32Array(TILE_SIZE * TILE_SIZE)
  for (let j = 0; j < TILE_SIZE; j++) {
    const y = onBase(y0, size, j)
    for (let i = 0; i < TILE_SIZE; i++) {
      out[j * TILE_SIZE + i] = slopeBetween(slopeAt, onBase(x0, size, i), y)
    }
  }
  return out
}

/** The neighbours of its z13 tile whose elevation a tile needs. */
export function neighboursOfTile(tile: TileId): Neighbour[] {
  const { x0, y0, size } = baseWindow(tile)
  const more = size === TILE_SIZE ? 0 : 1
  return neighboursFor(x0 - more, y0 - more, x0 + size - 1 + more, y0 + size - 1 + more)
}

/** The RGBA pixels of a slope. */
export function paintSlope(slope: Float32Array, colours?: Risc): Uint8ClampedArray {
  const ends = colours && gradeEnds(colours)
  const out = new Uint8ClampedArray(slope.length * 4)
  for (let i = 0; i < slope.length; i++) out.set(gradedColour(slope[i] as number, ends), i * 4)
  return out
}
