import { PMTiles } from 'pmtiles'
import { MAPTERHORN_PLANET } from '../sources'
import type { DecodedImage, SlopeTileDeps, TileId } from './core'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
/** Highest zoom of `planet.pmtiles`. Finer tiles come from the regional archives. */
export const PLANET_MAX_ZOOM = 12
/** Zoom of the tile that names a regional archive (`6-X-Y.pmtiles`). */
const REGION_ZOOM = 6
const REGIONAL_BASE = 'https://download.mapterhorn.com'

/** Where the pixels of a DEM tile really come from. */
export type DemTileSource = 'planet' | 'regional' | 'planet-overscaled'

export interface DemTile {
  data: ArrayBuffer
  /** Zoom of the data behind the pixels. Lower than the requested zoom when overscaled. */
  dataZoom: number
  source: DemTileSource
}

/** The part of PMTiles the source needs, so tests can stand in an archive. */
export interface DemArchive {
  getHeader: () => Promise<unknown>
  getZxy: (
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal,
  ) => Promise<{ data: ArrayBuffer } | undefined>
}

export interface DemSourceDeps {
  decodeImage: SlopeTileDeps['decodeImage']
  encodePng: SlopeTileDeps['encodePng']
  planetUrl?: string
  /** Regional archive URL for a region tile. Defaults to Mapterhorn `6-X-Y.pmtiles`. */
  regionalUrl?: (x: number, y: number) => string
  /** Opens an archive. Called once per URL while the archive stays usable. */
  openArchive?: (url: string) => DemArchive
}

export function regionalArchiveUrl(x: number, y: number): string {
  return `${REGIONAL_BASE}/${REGION_ZOOM}-${x}-${y}.pmtiles`
}

/** The regional archive tile (z6) that holds a tile of zoom 6 or more. */
export function regionOf({ z, x, y }: TileId): { x: number; y: number } {
  if (z < REGION_ZOOM) throw new Error(`Zoom ${z} is above the regional archive zoom`)
  return {
    x: Math.floor(x / 2 ** (z - REGION_ZOOM)),
    y: Math.floor(y / 2 ** (z - REGION_ZOOM)),
  }
}

/**
 * The planet tile that stands in for a finer tile, and the square of it that the finer tile
 * covers: `size` pixels from (`x0`, `y0`), to be upsampled by `scale` to the tile size.
 */
export function overscaleWindow(tile: TileId): {
  parent: TileId
  scale: number
  x0: number
  y0: number
  size: number
} {
  const shift = tile.z - PLANET_MAX_ZOOM
  if (shift < 1) throw new Error(`Zoom ${tile.z} needs no overscale`)
  const scale = 2 ** shift
  const size = TILE_SIZE / scale
  return {
    parent: {
      z: PLANET_MAX_ZOOM,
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
 * Upsamples a square window of a Terrarium tile to the full tile size. Elevations (not the
 * colour channels) are interpolated bilinearly between pixel centres, so a ramp stays a ramp.
 * Samples at the window edge read the parent's pixels just outside it, clamped to the parent.
 * Known limit: at the edge of the parent the clamp repeats its last pixel, so between two
 * neighbouring parents the gradient is flat over one or two output columns (a seam that
 * only appears in fallback tiles, every second tile).
 */
export function overscaleTerrarium(
  parent: DecodedImage,
  win: { scale: number; x0: number; y0: number },
): Uint8ClampedArray {
  const { width, height } = parent
  const elevation = decodeTerrariumTile(parent.data)
  const out = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4)
  const at = (px: number, py: number) =>
    elevation[
      Math.min(height - 1, Math.max(0, py)) * width + Math.min(width - 1, Math.max(0, px))
    ] ?? 0
  for (let j = 0; j < TILE_SIZE; j++) {
    const sy = win.y0 + (j + 0.5) / win.scale - 0.5
    const y0 = Math.floor(sy)
    const fy = sy - y0
    for (let i = 0; i < TILE_SIZE; i++) {
      const sx = win.x0 + (i + 0.5) / win.scale - 0.5
      const x0 = Math.floor(sx)
      const fx = sx - x0
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
      encodeTerrarium(top * (1 - fy) + bottom * fy, out, (j * TILE_SIZE + i) * 4)
    }
  }
  return out
}

/** The message PMTiles' fetch source gives for an HTTP 404. */
const isNotFound = (error: unknown) =>
  error instanceof Error && /^Bad response code: 404$/.test(error.message)

/**
 * DEM tiles for the slope layer. Up to z12 they come from `planet.pmtiles`. From z13 they come
 * from the regional Mapterhorn archive of the tile. When that archive does not exist (404 on
 * its header) or has no such tile, the z12 planet tile stands in, overscaled, with no error.
 * Any other failure (network, 5xx, a 404 on tile data) rejects so MapLibre retries the tile,
 * and the archive is opened afresh: PMTiles keeps a failed header read for good.
 * One PMTiles instance per archive.
 */
export function createDemSource(deps: DemSourceDeps) {
  const planetUrl = deps.planetUrl ?? MAPTERHORN_PLANET
  const regionalUrl = deps.regionalUrl ?? regionalArchiveUrl
  const open = deps.openArchive ?? ((url: string) => new PMTiles(url))
  const archives = new Map<string, DemArchive>()
  /** Regional archives whose header answered 404: not asked again. */
  const absent = new Set<string>()

  const archive = (url: string) => {
    let a = archives.get(url)
    if (!a) {
      a = open(url)
      archives.set(url, a)
    }
    return a
  }

  /** Forgets a failed instance, unless a newer one has already replaced it. */
  const drop = (url: string, instance: DemArchive) => {
    if (archives.get(url) === instance) archives.delete(url)
  }

  async function planetTile(tile: TileId, signal?: AbortSignal): Promise<ArrayBuffer | undefined> {
    const instance = archive(planetUrl)
    try {
      return (await instance.getZxy(tile.z, tile.x, tile.y, signal))?.data
    } catch (error) {
      signal?.throwIfAborted()
      drop(planetUrl, instance)
      throw error
    }
  }

  async function regionalTile(
    tile: TileId,
    signal?: AbortSignal,
  ): Promise<ArrayBuffer | undefined> {
    const region = regionOf(tile)
    const url = regionalUrl(region.x, region.y)
    if (absent.has(url)) return undefined
    const instance = archive(url)
    try {
      try {
        await instance.getHeader()
      } catch (error) {
        if (!isNotFound(error)) throw error
        absent.add(url)
        drop(url, instance)
        return undefined
      }
      return (await instance.getZxy(tile.z, tile.x, tile.y, signal))?.data
    } catch (error) {
      signal?.throwIfAborted()
      drop(url, instance)
      throw error
    }
  }

  async function overscaled(tile: TileId, signal?: AbortSignal): Promise<DemTile | undefined> {
    const win = overscaleWindow(tile)
    const bytes = await planetTile(win.parent, signal)
    if (!bytes) return undefined
    const parent = await deps.decodeImage(bytes)
    signal?.throwIfAborted()
    const rgba = overscaleTerrarium(parent, win)
    const data = await deps.encodePng(rgba, TILE_SIZE, TILE_SIZE)
    return { data, dataZoom: PLANET_MAX_ZOOM, source: 'planet-overscaled' }
  }

  async function getDemTile(tile: TileId, signal?: AbortSignal): Promise<DemTile | undefined> {
    if (tile.z <= PLANET_MAX_ZOOM) {
      const data = await planetTile(tile, signal)
      return data ? { data, dataZoom: tile.z, source: 'planet' } : undefined
    }
    const data = await regionalTile(tile, signal)
    if (data) return { data, dataZoom: tile.z, source: 'regional' }
    return overscaled(tile, signal)
  }

  return {
    getDemTile,
    /** Same contract as `SlopeTileDeps.getTile`. */
    getTile: async (tile: TileId, signal?: AbortSignal) => (await getDemTile(tile, signal))?.data,
  }
}
