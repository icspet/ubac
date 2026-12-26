/** Paints a slope tile of z13 to z15 from the z13 elevation (spec 005, FR-006 to FR-009). */
import { gradedColour, gradeEnds } from './classify'
import type { TileId } from './core'
import {
  baseWindow,
  groundAround,
  onBase,
  type Side,
  sidesFor,
  slopeBetween,
  slopeBlock,
} from './interpolate'
import type { Risc } from './palette'
import type { ElevationGrid, SideGrids } from './point'

const TILE_SIZE = 512

/** The slope of every pixel of a tile of z13 or finer, row by row. `centre` is its z13 tile. */
export function closeUpSlope(
  tile: TileId,
  centre: ElevationGrid,
  sides: SideGrids,
  cellSize: number,
): Float32Array {
  const { x0, y0, size } = baseWindow(tile)
  const width = size + 2
  // One pixel more on each side, to interpolate up to the border.
  const block = slopeBlock(groundAround(centre, sides), [x0 - 1, y0 - 1, width, width], cellSize)
  const slopeAt = (x: number, y: number) => block[(y - y0 + 1) * width + x - x0 + 1] as number
  const out = new Float32Array(TILE_SIZE * TILE_SIZE)
  for (let j = 0; j < TILE_SIZE; j++) {
    const y = onBase(y0, size, j)
    for (let i = 0; i < TILE_SIZE; i++) {
      out[j * TILE_SIZE + i] = slopeBetween(slopeAt, centre.size, sides, onBase(x0, size, i), y)
    }
  }
  return out
}

/** The elevation a tile needs from its neighbours: see `sidesFor`. */
export function sidesOfTile(tile: TileId): Side[] {
  const { x0, y0, size } = baseWindow(tile)
  return sidesFor(x0, y0, x0 + size - 1, y0 + size - 1)
}

/** The RGBA pixels of a slope. */
export function paintSlope(slope: Float32Array, colours?: Risc): Uint8ClampedArray {
  const ends = colours && gradeEnds(colours)
  const out = new Uint8ClampedArray(slope.length * 4)
  for (let i = 0; i < slope.length; i++) out.set(gradedColour(slope[i] as number, ends), i * 4)
  return out
}
