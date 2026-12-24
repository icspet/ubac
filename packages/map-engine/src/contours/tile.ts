/**
 * The contour lines of a map tile, from the elevation the app reads. The tile takes one sample
 * beyond each side from its neighbours, so both sides of a border trace the same ground and their
 * lines meet (spec 011).
 */
import type { TileId } from '../slope/core'
import { contourInterval, simplify, traceContours } from './contours'
import { EXTENT, encodeContours, type Line } from './mvt'

/** The finest elevation the lines are traced from: the zoom of the point readout. */
const CONTOUR_DEM_ZOOM = 13
/** Deepest tile zoom of the source; the map stretches it past that. */
export const CONTOUR_MAX_ZOOM = 14
const DEM_SIZE = 512
/** Samples across a tile. */
const CELLS = 256
/** With one more on each side. */
const GRID = CELLS + 2
/** In samples. */
const SIMPLIFY = 0.25

/** Where a tile lies in the pixels of the whole world at the zoom of its elevation. */
function demWindow({ z, x, y }: TileId) {
  const demZ = Math.min(z, CONTOUR_DEM_ZOOM)
  const size = DEM_SIZE / 2 ** (z - demZ)
  return { demZ, left: x * size, top: y * size, step: size / CELLS }
}

/** The elevation tiles a map tile is traced from. */
export function demTilesFor(tile: TileId): TileId[] {
  const { demZ, left, top, step } = demWindow(tile)
  const across = 2 ** demZ
  const span = (from: number) => {
    const first = Math.floor((from - step) / DEM_SIZE)
    const last = Math.floor((from + CELLS * step + step - 1) / DEM_SIZE)
    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  }
  return span(top)
    .filter((y) => y >= 0 && y < across)
    .flatMap((y) => span(left).map((x) => ({ z: demZ, x: (x + across) % across, y })))
}

/**
 * The vector tile of a map tile. `elevationAt` reads a pixel of the world at the zoom of
 * `demTilesFor`, in metres, NaN where there is none.
 */
export function contourTile(
  tile: TileId,
  elevationAt: (px: number, py: number) => number,
): Uint8Array {
  const levels = contourInterval(tile.z)
  if (!levels) return new Uint8Array(0)
  const { left, top, step } = demWindow(tile)
  const grid = new Float32Array(GRID * GRID)
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      let sum = 0
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const metres = elevationAt(left + (i - 1) * step + dx, top + (j - 1) * step + dy)
          // Exactly 0 m, or far below any ground, is how a source fills what it does not have.
          sum += metres === 0 || metres < -1000 ? Number.NaN : metres
        }
      }
      grid[j * GRID + i] = sum / (step * step)
    }
  }
  const unit = EXTENT / CELLS
  const lines: Line[] = traceContours(grid, GRID, levels.interval).flatMap(({ level, points }) => {
    const rounded = simplify(points, SIMPLIFY)
      // Sample 0 is half a sample before the tile.
      .map(([x, y]): [number, number] => [
        Math.round((x - 0.5) * unit),
        Math.round((y - 0.5) * unit),
      ])
      .filter(([x, y], i, all) => i === 0 || x !== all[i - 1]?.[0] || y !== all[i - 1]?.[1])
    return rounded.length > 1
      ? [{ ele: level, index: level % levels.index === 0, points: rounded }]
      : []
  })
  return encodeContours(lines)
}
