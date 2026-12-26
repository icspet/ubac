/**
 * The contour lines of a map tile, from the elevation the app reads (spec 011).
 *
 * The elevation is that of the tile's own zoom, up to the readout's: what the relief has loaded. So
 * a line keeps its shape as the map zooms in: from z13 on it is the same ground, and at z12 it is
 * drawn with a sample a pixel. Read coarser, the lines jumped at each zoom.
 */
import type { TileId } from '../slope/core'
import { READOUT_ZOOM } from '../slope/zooms'
import { contourInterval, type Point, simplify, traceContours } from './contours'
import { EXTENT, encodeContours, type Line } from './mvt'

/** Deepest tile zoom of the source; the map stretches it past that. */
export const CONTOUR_MAX_ZOOM = READOUT_ZOOM + 1
export const DEM_SIZE = 512
/** In samples. */
const SIMPLIFY = 0.25

/** How far a line goes on towards the border, in samples: one along it would run off for ever. */
const MOST_REACH = 4

/** The zoom of the elevation a tile is traced from. */
const demZoom = (z: number) => Math.min(z, READOUT_ZOOM)
/** Samples across a tile. */
const cellsOf = (z: number) => DEM_SIZE / 2 ** (z - demZoom(z))

/** The elevation tile that a map tile is, or is a part of. */
export function ownDemTile({ z, x, y }: TileId): TileId {
  const deeper = z - demZoom(z)
  return { z: z - deeper, x: x >> deeper, y: y >> deeper }
}

/**
 * The elevation tiles a map tile is traced from: its own, and those to the right and below that lend
 * it a row of samples. Not the four sides, which would load a ring of elevation out of view.
 */
export function demTilesFor(tile: TileId): TileId[] {
  const { z } = ownDemTile(tile)
  const across = 2 ** z
  const cells = cellsOf(tile.z)
  const span = (at: number) => [
    ...new Set([at * cells, (at + 1) * cells].map((sample) => Math.floor(sample / DEM_SIZE))),
  ]
  return span(tile.y)
    .filter((row) => row < across)
    .flatMap((row) => span(tile.x).map((column) => ({ z, x: column % across, y: row })))
}

/**
 * A line that begins at the first sample goes on for the half sample up to the border, where the
 * line of the neighbour ends: it has traced the cell across it. On real ground the two are 0.1
 * samples apart at the median, and never 2.
 */
function toBorder([first, second, ...rest]: Point[]): Point[] {
  if (!first || !second) return first ? [first] : []
  const reach = [0, 1]
    .filter((axis) => first[axis] === 0)
    .map((axis) => 0.5 / Math.abs((first[axis] as number) - (second[axis] as number)))
  if (reach.length === 0) return [first, second, ...rest]
  const [dx, dy] = [first[0] - second[0], first[1] - second[1]]
  const share = Math.min(...reach, MOST_REACH / Math.hypot(dx, dy))
  return [[first[0] + dx * share, first[1] + dy * share], first, second, ...rest]
}

/**
 * The vector tile of a map tile. `elevationAt` reads a pixel of the world at the zoom of
 * `ownDemTile`, in metres, NaN where there is none. `coarse`: the elevation of the tile was
 * upsampled from a coarser one.
 */
export function contourTile(
  { z, x, y }: TileId,
  elevationAt: (px: number, py: number) => number,
  coarse = false,
): Uint8Array {
  const levels = contourInterval(z, coarse)
  if (!levels) return new Uint8Array(0)
  const cells = cellsOf(z)
  // One more on the right and below: the cells that lie across those borders.
  const size = cells + 1
  const grid = new Float32Array(size * size)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const metres = elevationAt(x * cells + i, y * cells + j)
      // Exactly 0 m, or far below any ground, is how a source fills what it does not have.
      grid[j * size + i] = metres === 0 || metres < -1000 ? Number.NaN : metres
    }
  }
  const unit = EXTENT / cells
  /** Kept whole on both sides, so that their lines cross the border at the same place. */
  const atBorder = ([px, py]: Point) => px <= 1 || py <= 1 || px >= cells - 1 || py >= cells - 1
  const lines: Line[] = traceContours(grid, size, levels.interval).flatMap(({ level, points }) => {
    const whole = toBorder(toBorder(simplify(points, SIMPLIFY, atBorder)).reverse())
    const rounded = whole
      // Sample 0 is half a sample into the tile.
      .map(([px, py]): [number, number] => [
        Math.round((px + 0.5) * unit),
        Math.round((py + 0.5) * unit),
      ])
      .filter(([px, py], i, all) => i === 0 || px !== all[i - 1]?.[0] || py !== all[i - 1]?.[1])
    return rounded.length > 1
      ? [{ ele: level, index: level % levels.index === 0, points: rounded }]
      : []
  })
  return encodeContours(lines)
}
