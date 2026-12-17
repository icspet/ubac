import { slopeColor } from './classify'
import { NEIGHBOUR_OFFSETS, padElevation } from './pad'
import { metersPerPixel, slopeDegreesPadded } from './slope'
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

/** The tile next to `tile` by (dx, dy). Wraps around the antimeridian; none past the poles. */
export function neighbourTile(tile: TileId, dx: number, dy: number): TileId | undefined {
  const n = 2 ** tile.z
  const y = tile.y + dy
  if (y < 0 || y >= n) return undefined
  return { z: tile.z, x: (tile.x + dx + n) % n, y }
}

/**
 * Raw bytes of the 8 tiles around `tile`, in `NEIGHBOUR_OFFSETS` order. A tile that is missing
 * or fails to load (not an abort) is undefined: its border then repeats the edge pixel.
 */
export function fetchNeighbours(
  tile: TileId,
  getTile: SlopeTileDeps['getTile'],
  signal?: AbortSignal,
): Promise<(ArrayBuffer | undefined)[]> {
  return Promise.all(
    NEIGHBOUR_OFFSETS.map(async ([dx, dy]) => {
      const next = neighbourTile(tile, dx, dy)
      if (!next) return undefined
      try {
        return await getTile(next, signal)
      } catch {
        signal?.throwIfAborted()
        return undefined
      }
    }),
  )
}

/**
 * Slope PNG for one tile. Its borders are computed with the elevations of the neighbouring
 * tiles, so adjacent tiles meet without a seam.
 * A tile missing from the archive gives a fully transparent PNG.
 */
export async function slopeTilePng(
  tile: TileId,
  deps: SlopeTileDeps,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const bytes = await deps.getTile(tile, signal)
  if (!bytes) {
    return deps.encodePng(new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4), TILE_SIZE, TILE_SIZE)
  }
  const neighbourBytes = await fetchNeighbours(tile, deps.getTile, signal)
  const t0 = performance.now()
  const [{ data, width, height }, ...around] = await Promise.all([
    deps.decodeImage(bytes),
    ...neighbourBytes.map((b) => b && deps.decodeImage(b).catch(() => undefined)),
  ])
  signal?.throwIfAborted()
  const t1 = performance.now()
  const cell = metersPerPixel(tileCentreLatitude(tile.z, tile.y), tile.z)
  const padded = padElevation(
    decodeTerrariumTile(data),
    width,
    // An image of another size is not a tile of this grid: treat it as missing.
    around.map((image) =>
      image?.width === width && image.height === height ? image.data : undefined,
    ),
  )
  const slope = slopeDegreesPadded(padded, width, height, cell)
  const rgba = new Uint8ClampedArray(slope.length * 4)
  for (let i = 0; i < slope.length; i++) rgba.set(slopeColor(slope[i] ?? 0), i * 4)
  const t2 = performance.now()
  const png = await deps.encodePng(rgba, width, height)
  deps.onTiming?.({ decodeMs: t1 - t0, computeMs: t2 - t1, encodeMs: performance.now() - t2 })
  return png
}
