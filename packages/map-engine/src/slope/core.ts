import { slopeColor } from './classify'
import { metersPerPixel, slopeDegrees } from './slope'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
const MAX_LATITUDE = 85.0511

export interface TileId {
  z: number
  x: number
  y: number
}

export interface DecodedImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Everything that touches the network or the browser, injected so the core stays pure. */
export interface SlopeTileDeps {
  /** Raw DEM tile bytes (Terrarium WebP or PNG), or undefined when the archive has no such tile. */
  getTile: (tile: TileId, signal?: AbortSignal) => Promise<ArrayBuffer | undefined>
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
  /** Called once per computed tile with the milliseconds spent in each main-thread step. */
  onTiming?: (timing: SlopeTileTiming) => void
}

/**
 * Per-tile cost. `computeMs` is the pure part (Terrarium decode, Horn slope, classify) that
 * constitution V caps at 4 ms on the main thread. `decodeMs` and `encodeMs` are the browser's
 * image decode and PNG encode, which run partly off the main thread.
 */
export interface SlopeTileTiming {
  decodeMs: number
  computeMs: number
  encodeMs: number
}

/** Latitude of the middle of a Web Mercator tile row, clamped so cos(lat) never reaches 0. */
export function tileCentreLatitude(z: number, y: number): number {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / 2 ** z
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI
  return Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
}

/** Slope PNG for one tile. A tile missing from the archive gives a fully transparent PNG. */
export async function slopeTilePng(
  tile: TileId,
  deps: SlopeTileDeps,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const bytes = await deps.getTile(tile, signal)
  if (!bytes) {
    return deps.encodePng(new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4), TILE_SIZE, TILE_SIZE)
  }
  const t0 = performance.now()
  const { data, width, height } = await deps.decodeImage(bytes)
  signal?.throwIfAborted()
  const t1 = performance.now()
  const cell = metersPerPixel(tileCentreLatitude(tile.z, tile.y), tile.z)
  const slope = slopeDegrees(decodeTerrariumTile(data), width, height, cell)
  const rgba = new Uint8ClampedArray(slope.length * 4)
  for (let i = 0; i < slope.length; i++) rgba.set(slopeColor(slope[i] ?? 0), i * 4)
  const t2 = performance.now()
  const png = await deps.encodePng(rgba, width, height)
  deps.onTiming?.({ decodeMs: t1 - t0, computeMs: t2 - t1, encodeMs: performance.now() - t2 })
  return png
}
