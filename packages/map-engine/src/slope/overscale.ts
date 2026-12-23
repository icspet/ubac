/**
 * A finer tile made from a coarser one. Apart from `dem-source`, so the workers that resample do
 * not load the archive reader with it.
 */
import type { DecodedImage, TileId } from './core'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
/** Highest zoom of `planet.pmtiles`. Finer tiles come from the regional archives. */
export const PLANET_MAX_ZOOM = 12

/** The square of a planet tile that a finer tile covers. See `overscaleWindow`. */
export interface OverscaleWindow {
  parent: TileId
  scale: number
  x0: number
  y0: number
  size: number
}

/**
 * The coarser tile (the planet's z12 unless `parentZoom` says otherwise) that stands in for a finer
 * tile, and the square of it that the finer tile covers: `size` pixels from (`x0`, `y0`), to be
 * upsampled by `scale` to the tile size.
 */
export function overscaleWindow(tile: TileId, parentZoom = PLANET_MAX_ZOOM): OverscaleWindow {
  const shift = tile.z - parentZoom
  if (shift < 1) throw new Error(`Zoom ${tile.z} needs no overscale`)
  const scale = 2 ** shift
  const size = TILE_SIZE / scale
  return {
    parent: {
      z: parentZoom,
      x: Math.floor(tile.x / scale),
      y: Math.floor(tile.y / scale),
    },
    scale,
    x0: (tile.x % scale) * size,
    y0: (tile.y % scale) * size,
    size,
  }
}

/** Terrarium RGB for an elevation in metres (alpha 255). */
function encodeTerrarium(metres: number, out: Uint8ClampedArray, offset: number): void {
  const v = Math.round((metres + 32768) * 256)
  out[offset] = Math.floor(v / 65536) % 256
  out[offset + 1] = Math.floor(v / 256) % 256
  out[offset + 2] = v % 256
  out[offset + 3] = 255
}

/**
 * Elevation of pixel (`i`, `j`) of an overscaled tile, rounded to the 1/256 m step of Terrarium,
 * so it is exactly what decoding the tile `overscaleTerrarium` makes would give. `parentAt`
 * reads the parent's elevation and clamps to its edge. The point readout uses it to read a few
 * pixels without making the whole tile.
 */
export function overscaledElevation(
  parentAt: (px: number, py: number) => number,
  win: Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>,
  i: number,
  j: number,
): number {
  const sy = win.y0 + (j + 0.5) / win.scale - 0.5
  const y0 = Math.floor(sy)
  const fy = sy - y0
  const sx = win.x0 + (i + 0.5) / win.scale - 0.5
  const x0 = Math.floor(sx)
  const fx = sx - x0
  const top = parentAt(x0, y0) * (1 - fx) + parentAt(x0 + 1, y0) * fx
  const bottom = parentAt(x0, y0 + 1) * (1 - fx) + parentAt(x0 + 1, y0 + 1) * fx
  return Math.round((top * (1 - fy) + bottom * fy + 32768) * 256) / 256 - 32768
}

/**
 * Upsamples a square window of a Terrarium tile to the full tile size. Elevations (not the
 * colour channels) are interpolated bilinearly between pixel centres, so a ramp stays a ramp.
 * Samples at the window edge read the parent's pixels just outside it, clamped to the parent.
 * `clamp` (the default, what the slope build and the readout do) repeats the last pixel past the
 * parent's edge, so two neighbouring parents meet with a flat strip. `extend` carries the last
 * gradient on instead: the relief uses it, because at z15 the flat strip would show as a step.
 */
export function overscaleTerrarium(
  parent: DecodedImage,
  win: Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>,
  edge: 'clamp' | 'extend' = 'clamp',
): Uint8ClampedArray {
  const { width, height } = parent
  const elevation = decodeTerrariumTile(parent.data)
  const out = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4)
  const inside = (px: number, py: number) =>
    elevation[
      Math.min(height - 1, Math.max(0, py)) * width + Math.min(width - 1, Math.max(0, px))
    ] ?? 0
  /** One pixel past an edge: the last gradient carried on. */
  const past = (p: number, size: number, read: (p: number) => number) => {
    if (p < 0) return 2 * read(0) - read(1)
    if (p >= size) return 2 * read(size - 1) - read(size - 2)
    return read(p)
  }
  const at =
    edge === 'clamp'
      ? inside
      : (px: number, py: number) => past(py, height, (y) => past(px, width, (x) => inside(x, y)))
  for (let j = 0; j < TILE_SIZE; j++) {
    for (let i = 0; i < TILE_SIZE; i++) {
      encodeTerrarium(overscaledElevation(at, win, i, j), out, (j * TILE_SIZE + i) * 4)
    }
  }
  return out
}
