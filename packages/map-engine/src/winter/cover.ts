/**
 * What grows or lies on each pixel of a winter tile, from its forest tile (spec 019). The archives
 * (`scripts/forest_tiles.py`) hold zooms up to 12, as 514 px: the 512 of the tile and one more on
 * each side, so that no neighbour is read. Over zoom 12 a tile takes its part of the z12 one.
 */
import type { DecodedImage, TileId } from '../slope/core'
import { type GroundCover, grain, mercatorPixel } from './paint'

/** The finest zoom the forest archives hold. */
export const FOREST_MAX_ZOOM = 12
/** Pixels of a side of a forest tile, without its border. */
const SIZE = 512
const SIDE = SIZE + 2
/** The values of its red channel. */
const NONE = 0
const TREES = 2
const WATER = 3

/**
 * Up close, where one source pixel is many painted ones, how far the place that is read moves, in
 * source pixels, so that the edge of the forest is not a stair. `WARP_APART` metres keep the two
 * directions apart.
 */
const WARP = 0.35
const WARP_APART = 5000

/** The tile of the forest archives that covers `tile`: itself, or its z12 parent. */
export function forestTile(tile: TileId): TileId {
  const shift = tile.z - FOREST_MAX_ZOOM
  if (shift <= 0) return tile
  return { z: FOREST_MAX_ZOOM, x: tile.x >> shift, y: tile.y >> shift }
}

/** The weights of three source pixels for a place `t` from the middle one (a quadratic B-spline). */
const weights = (t: number) => [0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2] as const

/**
 * The cover of the pixels of `tile`, painted `size` to a side, from `image`, the picture of its
 * forest tile. Answers nothing where the archive has no data.
 */
export function groundCover(
  image: DecodedImage,
  tile: TileId,
  size: number,
): (x: number, y: number) => GroundCover | undefined {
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
  const pixel = mercatorPixel(tile.z, size)
  /** Kept where the three pixels around it are in the picture. */
  const inside = (at: number) => Math.min(SIZE + 0.49, Math.max(0.5, at))

  return (x, y) => {
    const east = (tile.x * size + x + 0.5) * pixel
    const south = (tile.y * size + y + 0.5) * pixel
    const move = step < 1 ? WARP : 0
    const u = inside(left + (x + 0.5) * step + 0.5 + move * grain(east, south, pixel))
    const v = inside(top + (y + 0.5) * step + 0.5 + move * grain(east + WARP_APART, south, pixel))
    const i = Math.round(u)
    const j = Math.round(v)
    if (data[(j * SIDE + i) * 4] === NONE) return undefined
    const across = weights(u - i)
    const down = weights(v - j)
    let trees = 0
    let water = 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const value = data[((j + dy) * SIDE + i + dx) * 4]
        const weight = (across[(dx + 1) as 0] as number) * (down[(dy + 1) as 0] as number)
        if (value === TREES) trees += weight
        else if (value === WATER) water += weight
      }
    }
    return { trees, water }
  }
}
