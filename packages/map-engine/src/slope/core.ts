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

const tileKey = (t: TileId) => `${t.z}/${t.x}/${t.y}`

/**
 * Raw bytes of the 4 side neighbours of `tile`, in `NEIGHBOUR_OFFSETS` order (the 4 diagonal
 * entries stay undefined: `padElevation` fills a corner from the side neighbour next to it,
 * which changes only the 4 corner pixels of a tile). A tile that is missing
 * or fails to load (not an abort) is undefined: its border then repeats the edge pixel, and
 * MapLibre keeps the tile with that seam. At low zoom several neighbours are the same tile (or
 * the centre, given as `centre`): each is fetched once and the entries share its bytes.
 */
export function fetchNeighbours(
  tile: TileId,
  getTile: SlopeTileDeps['getTile'],
  signal?: AbortSignal,
  centre?: Promise<ArrayBuffer | undefined>,
): Promise<(ArrayBuffer | undefined)[]> {
  const fetched = new Map<string, Promise<ArrayBuffer | undefined>>()
  if (centre) fetched.set(tileKey(tile), centre)
  return Promise.all(
    NEIGHBOUR_OFFSETS.map(async ([dx, dy]) => {
      const next = neighbourTile(tile, dx, dy)
      if (!next || (dx !== 0 && dy !== 0)) return undefined
      try {
        let pending = fetched.get(tileKey(next))
        if (!pending) {
          pending = getTile(next, signal)
          fetched.set(tileKey(next), pending)
        }
        return await pending
      } catch {
        signal?.throwIfAborted()
        return undefined
      }
    }),
  )
}

/**
 * A `getTile` that answers from bytes already fetched: the tile and its neighbours. At low
 * zoom a neighbour can be the tile itself, so a gap never replaces bytes already there.
 */
export function bytesLookup(
  tile: TileId,
  bytes: ArrayBuffer | undefined,
  neighbours: readonly (ArrayBuffer | undefined)[],
): SlopeTileDeps['getTile'] {
  const available = new Map<string, ArrayBuffer | undefined>([[tileKey(tile), bytes]])
  NEIGHBOUR_OFFSETS.forEach(([dx, dy], i) => {
    const next = neighbourTile(tile, dx, dy)
    if (next && !available.get(tileKey(next))) available.set(tileKey(next), neighbours[i])
  })
  return async (t) => available.get(tileKey(t))
}

/**
 * The tile and its neighbours fetched together. When the tile itself is missing or fails, the
 * neighbour fetches are cancelled and `neighbours` is empty, so nothing lingers.
 */
export async function fetchTileAndNeighbours(
  tile: TileId,
  getTile: SlopeTileDeps['getTile'],
  signal?: AbortSignal,
): Promise<{ bytes: ArrayBuffer | undefined; neighbours: (ArrayBuffer | undefined)[] }> {
  const own = new AbortController()
  const relay = () => own.abort(signal?.reason)
  signal?.addEventListener('abort', relay, { once: true })
  const centre = getTile(tile, signal)
  const neighbours = fetchNeighbours(tile, getTile, own.signal, centre)
  neighbours.catch(() => {})
  try {
    const bytes = await centre
    if (!bytes) {
      own.abort()
      return { bytes, neighbours: [] }
    }
    return { bytes, neighbours: await neighbours }
  } catch (error) {
    own.abort()
    throw error
  } finally {
    signal?.removeEventListener('abort', relay)
  }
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
  const neighbourBytes = await fetchNeighbours(tile, deps.getTile, signal, Promise.resolve(bytes))
  const t0 = performance.now()
  // Neighbours that share bytes (low zoom) are decoded once.
  const decoded = new Map<ArrayBuffer, Promise<DecodedImage | undefined>>()
  let centreError: unknown
  const decode = (b: ArrayBuffer | undefined) => {
    if (!b) return undefined
    let image = decoded.get(b)
    if (!image) {
      image = deps.decodeImage(b).catch((error: unknown) => {
        if (b === bytes) centreError = error
        return undefined
      })
      decoded.set(b, image)
    }
    return image
  }
  const [centre, ...around] = await Promise.all([decode(bytes), ...neighbourBytes.map(decode)])
  if (!centre) {
    // The worker passes only the message across, so the cause goes in the message.
    const cause = centreError instanceof Error ? `: ${centreError.message}` : ''
    throw new Error(`Could not decode tile ${tileKey(tile)}${cause}`)
  }
  const { data, width, height } = centre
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
