/**
 * How much forest each pixel of a winter tile has, from its forest tile (spec 019). The water of
 * the archives is not read: the basemap draws the lakes, sharper and more of them.
 * The archives (`scripts/forest_tiles.py`) hold zooms up to 12, as 514 px: the 512 of the tile and one more on
 * each side, so that no neighbour is read. Over zoom 12 a tile takes its part of the z12 one.
 */
import type { DecodedImage, TileId } from '../slope/core'

/** The coarsest zoom the forest archives hold (`scripts/forest_tiles.py`). */
export const FOREST_MIN_ZOOM = 9
/** The finest zoom the forest archives hold. */
export const FOREST_MAX_ZOOM = 12
/** Pixels of a side of a forest tile, without its border. */
const SIZE = 512
const SIDE = SIZE + 2
/** The values of its red channel. */
const NONE = 0
const TREES = 2

/** The tile of the forest archives that covers `tile`: itself, or its z12 parent. */
export function forestTile(tile: TileId): TileId {
  const shift = tile.z - FOREST_MAX_ZOOM
  if (shift <= 0) return tile
  return { z: FOREST_MAX_ZOOM, x: tile.x >> shift, y: tile.y >> shift }
}

/** The weights of three source pixels for a place `t` from the middle one (a quadratic B-spline). */
const weights = (t: number) => [0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2] as const

/**
 * The share of trees, 0 to 1, of the pixels of `tile`, painted `size` to a side, from `image`, the picture of its
 * forest tile. Answers nothing where the archive has no data.
 */
export function treeCover(
  image: DecodedImage,
  tile: TileId,
  size: number,
): (x: number, y: number) => number | undefined {
  if (image.width !== SIDE || image.height !== SIDE) {
    throw new Error(
      `The forest tile of ${tile.z}/${tile.x}/${tile.y} is ${image.width}x${image.height}, not ${SIDE}`,
    )
  }
  const { data } = image
  const parent = forestTile(tile)
  const scale = 2 ** (tile.z - parent.z)
  /** Source pixels per painted one. */
  const step = SIZE / scale / size
  const left = (tile.x - parent.x * scale) * (SIZE / scale)
  const top = (tile.y - parent.y * scale) * (SIZE / scale)

  return (x, y) => {
    // Three source pixels are read round the place, smoothed: up close, where one is many painted
    // ones, the edge of the forest curves instead of stepping.
    const u = left + (x + 0.5) * step + 0.5
    const v = top + (y + 0.5) * step + 0.5
    const i = Math.round(u)
    const j = Math.round(v)
    if (data[(j * SIDE + i) * 4] === NONE) return undefined
    const across = weights(u - i)
    const down = weights(v - j)
    let trees = 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (data[((j + dy) * SIDE + i + dx) * 4] !== TREES) continue
        trees += (across[(dx + 1) as 0] as number) * (down[(dy + 1) as 0] as number)
      }
    }
    return trees
  }
}
