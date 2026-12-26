/**
 * The contour lines of a map tile, from the elevation the app reads (spec 011).
 *
 * The elevation is that of the tile's own zoom, up to the readout's: about what the relief loads. So
 * a line keeps its shape as the map zooms in: from z13 on it is the same ground, and at z12 it is
 * drawn with a sample a pixel. Read coarser, the lines jumped at each zoom.
 *
 * A tile takes one sample beyond each side from its neighbours, so both sides of a border trace the
 * same ground and their lines meet.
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
 * The elevation tiles a map tile is traced from: its own and those at the sides it touches. Not the
 * ones at the corners, for the one sample each would give (see `contourTile`).
 */
export function demTilesFor(tile: TileId): TileId[] {
  const own = ownDemTile(tile)
  const across = 2 ** own.z
  const cells = cellsOf(tile.z)
  const span = (at: number) => [
    ...new Set([at * cells - 1, (at + 1) * cells].map((sample) => Math.floor(sample / DEM_SIZE))),
  ]
  const beside = [
    ...span(tile.x).map((x) => ({ ...own, x: (x + across) % across })),
    ...span(tile.y).map((y) => ({ ...own, y })),
  ].filter(({ x, y }) => (x !== own.x || y !== own.y) && y >= 0 && y < across)
  return [own, ...beside]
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
  const size = cells + 2
  const grid = new Float32Array(size * size)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const metres = elevationAt(x * cells + i - 1, y * cells + j - 1)
      // Exactly 0 m, or far below any ground, is how a source fills what it does not have.
      grid[j * size + i] = metres === 0 || metres < -1000 ? Number.NaN : metres
    }
  }
  // A corner is of a tile that is not read: the plane of the three samples beside it.
  const sample = (i: number, j: number) => grid[j * size + i] as number
  const last = size - 1
  for (const [i, inX] of [
    [0, 1],
    [last, last - 1],
  ] as const) {
    for (const [j, inY] of [
      [0, 1],
      [last, last - 1],
    ] as const) {
      if (Number.isNaN(sample(i, j))) {
        grid[j * size + i] = sample(inX, j) + sample(i, inY) - sample(inX, inY)
      }
    }
  }
  const unit = EXTENT / cells
  /** The points across a border are kept by both sides, so their lines cross it at the same place. */
  const atBorder = ([px, py]: Point) => px <= 1 || py <= 1 || px >= cells || py >= cells
  const lines: Line[] = traceContours(grid, size, levels.interval).flatMap(({ level, points }) => {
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
