/**
 * The contour lines of a map tile, from the elevation the app reads. The tile takes one sample
 * beyond each side from its neighbours, so both sides of a border trace the same ground and their
 * lines meet (spec 011).
 *
 * The elevation is read one zoom lower than the tile: a quarter of an elevation tile, one sample a
 * pixel. It is about what the relief has already loaded, and at z14 it is the readout's zoom.
 */
import type { TileId } from '../slope/core'
import { READOUT_ZOOM } from '../slope/zooms'
import { contourInterval, type Point, simplify, traceContours } from './contours'
import { EXTENT, encodeContours, type Line } from './mvt'

/** Deepest tile zoom of the source; the map stretches it past that. */
export const CONTOUR_MAX_ZOOM = READOUT_ZOOM + 1
export const DEM_SIZE = 512
/** Samples across a tile. */
const CELLS = DEM_SIZE / 2
/** With one more on each side. */
const GRID = CELLS + 2
/** In samples. */
const SIMPLIFY = 0.25

/**
 * The points of the cells that lie across a border. Both sides keep them all, so their lines cross
 * the border at the same place.
 */
const atBorder = ([x, y]: Point) => x <= 1 || y <= 1 || x >= CELLS || y >= CELLS

/** The elevation tiles a map tile is traced from. */
export function demTilesFor({ z, x, y }: TileId): TileId[] {
  const across = 2 ** (z - 1)
  const span = (tile: number) => {
    const first = Math.floor((tile * CELLS - 1) / DEM_SIZE)
    return [first, first + 1]
  }
  return span(y)
    .filter((row) => row >= 0 && row < across)
    .flatMap((row) =>
      span(x).map((column) => ({ z: z - 1, x: (column + across) % across, y: row })),
    )
}

/**
 * The vector tile of a map tile. `elevationAt` reads a pixel of the world at the zoom of
 * `demTilesFor`, in metres, NaN where there is none. `coarse`: the elevation of the tile was
 * upsampled from a coarser one.
 */
export function contourTile(
  { z, x, y }: TileId,
  elevationAt: (px: number, py: number) => number,
  coarse = false,
): Uint8Array {
  const levels = contourInterval(z, coarse)
  if (!levels) return new Uint8Array(0)
  const grid = new Float32Array(GRID * GRID)
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const metres = elevationAt(x * CELLS + i - 1, y * CELLS + j - 1)
      // Exactly 0 m, or far below any ground, is how a source fills what it does not have.
      grid[j * GRID + i] = metres === 0 || metres < -1000 ? Number.NaN : metres
    }
  }
  const unit = EXTENT / CELLS
  const lines: Line[] = traceContours(grid, GRID, levels.interval).flatMap(({ level, points }) => {
    const rounded = simplify(points, SIMPLIFY, atBorder)
      // Sample 0 is half a sample before the tile.
      .map(([px, py]): [number, number] => [
        Math.round((px - 0.5) * unit),
        Math.round((py - 0.5) * unit),
      ])
      .filter(([px, py], i, all) => i === 0 || px !== all[i - 1]?.[0] || py !== all[i - 1]?.[1])
    return rounded.length > 1
      ? [{ ele: level, index: level % levels.index === 0, points: rounded }]
      : []
  })
  return encodeContours(lines)
}
