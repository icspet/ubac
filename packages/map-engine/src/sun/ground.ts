/**
 * Which terrain the sun view reads: a fine block of tiles under the middle of the view, and a
 * coarse one around it, for the shadows that come from outside and for the ground far away.
 */
import { MAX_LATITUDE, type TileId, tileCentreLatitude } from '../slope/core'
import { metersPerPixel } from '../slope/slope'
import { SHADE_REACH_M } from './shade'

/** Farther out nothing is computed. */
export const SUN_MIN_ZOOM = 10
/** Terrain around the view: its error is measured in specs/016-sol-i-ombra/plan.md. */
export const FAR_ZOOM = 9
/** Finer than this, a phone would read more than it can show in time. */
const NEAR_MAX_ZOOM = 13
/** Tiles on a side of each block, at most. The far one may need more for its margin. */
const NEAR_TILES = 4
const FAR_TILES = 3
const TILE = 512

export interface Block {
  z: number
  /** Its first tile. */
  x: number
  y: number
  cols: number
  rows: number
}

export interface SunView {
  lng: number
  lat: number
  zoom: number
  /** The map on the screen, in CSS pixels. */
  width: number
  height: number
  /** Points round the ground in view, as [lng, lat]. */
  outline: readonly (readonly [number, number])[]
}

/** [x, y] with the world as a square of side 1. */
const world = (lng: number, lat: number): [number, number] => {
  const within = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
  return [(lng + 180) / 360, (1 - Math.asinh(Math.tan((within * Math.PI) / 180)) / Math.PI) / 2]
}

type Range = [first: number, last: number]

/** The tiles from `low` to `high`, no more than `most`, kept round the middle. */
function around(low: number, high: number, z: number, most: number): Range {
  const n = 2 ** z
  let [first, last] = [Math.floor(low * n), Math.floor(high * n)]
  const middle = ((low + high) / 2) * n
  while (last - first + 1 > most) {
    if (middle - first > last + 1 - middle) first++
    else last--
  }
  return [Math.max(0, first), Math.min(n - 1, last)]
}

/** `need` with as much of `want` as fits in `most` tiles. */
function widen(need: Range, want: Range, most: number): Range {
  let [first, last] = [Math.min(need[0], want[0]), Math.max(need[1], want[1])]
  while (last - first + 1 > most && (first < need[0] || last > need[1])) {
    if (need[0] - first > last - need[1]) first++
    else last--
  }
  return [first, last]
}

export function sunBlocks({ lng, lat, zoom, width, height, outline }: SunView): {
  near: Block
  far: Block
} {
  const z = Math.max(SUN_MIN_ZOOM, Math.min(NEAR_MAX_ZOOM, Math.round(zoom)))
  const [cx, cy] = world(lng, lat)
  const half = (px: number) => px / TILE / 2 ** zoom / 2
  const [x0, x1] = around(cx - half(width), cx + half(width), z, NEAR_TILES)
  const [y0, y1] = around(cy - half(height), cy + half(height), z, NEAR_TILES)
  const near = { z, x: x0, y: y0, cols: x1 - x0 + 1, rows: y1 - y0 + 1 }

  // The world is this much smaller at this latitude, so the reach takes more of it.
  const reach = SHADE_REACH_M / (metersPerPixel(lat, 0) * TILE)
  const n = 2 ** z
  const most = 2 ** FAR_ZOOM
  const tiles = (low: number, high: number): Range => [
    Math.max(0, Math.floor((low - reach) * most)),
    Math.min(most - 1, Math.floor((high + reach) * most)),
  ]
  const seen = outline.map(([a, b]) => world(a, b))
  const extent = (axis: 0 | 1) => seen.map((point) => point[axis])
  const side = (first: number, last: number, axis: 0 | 1) => {
    const need = tiles(first / n, (last + 1) / n)
    const all = extent(axis)
    return all.length === 0
      ? need
      : widen(need, tiles(Math.min(...all), Math.max(...all)), FAR_TILES)
  }
  const [fx0, fx1] = side(x0, x1, 0)
  const [fy0, fy1] = side(y0, y1, 1)
  return { near, far: { z: FAR_ZOOM, x: fx0, y: fy0, cols: fx1 - fx0 + 1, rows: fy1 - fy0 + 1 } }
}

export function tilesOf({ z, x, y, cols, rows }: Block): TileId[] {
  return Array.from({ length: cols * rows }, (_, i) => ({
    z,
    x: x + (i % cols),
    y: y + Math.floor(i / cols),
  }))
}

/** Metres on the ground of one cell of a block, at its middle. */
export const cellOf = ({ z, y, rows }: Block) =>
  metersPerPixel(tileCentreLatitude(z, y + (rows - 1) / 2), z)

type Corner = [number, number]

/** Corners as [lng, lat]: top left, top right, bottom right, bottom left. */
export function cornersOf({ z, x, y, cols, rows }: Block): [Corner, Corner, Corner, Corner] {
  const n = 2 ** z
  const lng = (column: number) => (column / n) * 360 - 180
  const lat = (row: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI
  const [west, east, north, south] = [lng(x), lng(x + cols), lat(y), lat(y + rows)]
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ]
}

/** The cell of a block at a place, or undefined outside it. */
export function cellAt(block: Block, lng: number, lat: number): number | undefined {
  const [wx, wy] = world(lng, lat)
  const n = 2 ** block.z
  const x = Math.floor((wx * n - block.x) * TILE)
  const y = Math.floor((wy * n - block.y) * TILE)
  const width = block.cols * TILE
  if (x < 0 || y < 0 || x >= width || y >= block.rows * TILE) return undefined
  return y * width + x
}

export const sameBlock = (a: Block | undefined, b: Block) =>
  a !== undefined &&
  a.z === b.z &&
  a.x === b.x &&
  a.y === b.y &&
  a.cols === b.cols &&
  a.rows === b.rows
