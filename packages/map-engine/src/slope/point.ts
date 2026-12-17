import { DEM_MAX_ZOOM } from '../sources'
import { type SlopeTileDeps, type TileId, tileCentreLatitude } from './protocol'
import { metersPerPixel, slopeDegrees } from './slope'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
const MAX_LATITUDE = 85.0511
const CACHE_SIZE = 4

/**
 * DEM zoom to read for a map zoom: the zoom of the 512 px tiles the slope layer paints, so a
 * readout agrees with the colour under it. The archive stops at its max zoom.
 */
export function readoutZoom(mapZoom: number): number {
  return Math.min(DEM_MAX_ZOOM, Math.max(0, Math.floor(mapZoom)))
}

export interface PointReading {
  /** Metres above sea level at the DEM pixel under the point. */
  elevation: number
  /** Horn slope in degrees over the 3x3 pixels around it, as the slope layer paints it. */
  slope: number
}

export interface TilePixel {
  tile: TileId
  /** Pixel column and row inside the 512 px tile. */
  px: number
  py: number
}

/** Which DEM pixel a longitude and latitude fall in at a zoom. Undefined beyond Web Mercator. */
export function lngLatToTilePixel(lng: number, lat: number, zoom: number): TilePixel | undefined {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > MAX_LATITUDE) {
    return undefined
  }
  const n = 2 ** zoom
  const rad = (lat * Math.PI) / 180
  const fx = (((((lng + 180) / 360) % 1) + 1) % 1) * n
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  const x = Math.min(n - 1, Math.floor(fx))
  const y = Math.min(n - 1, Math.max(0, Math.floor(fy)))
  const px = Math.min(TILE_SIZE - 1, Math.floor((fx - x) * TILE_SIZE))
  const py = Math.min(TILE_SIZE - 1, Math.floor((fy - y) * TILE_SIZE))
  return { tile: { z: zoom, x, y }, px, py }
}

/** Elevation and slope of one pixel of a decoded DEM tile. Edge pixels repeat, as in the layer. */
export function readPixel(
  elevation: Float32Array,
  width: number,
  height: number,
  px: number,
  py: number,
  cellSize: number,
): PointReading {
  const around = new Float32Array(9)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.min(width - 1, Math.max(0, px + dx))
      const y = Math.min(height - 1, Math.max(0, py + dy))
      around[(dy + 1) * 3 + dx + 1] = elevation[y * width + x] ?? 0
    }
  }
  return {
    elevation: elevation[py * width + px] ?? 0,
    slope: slopeDegrees(around, 3, 3, cellSize)[4] ?? 0,
  }
}

/**
 * Reads elevation and slope at a point. Resolves to undefined when the archive has no tile
 * there (no data), and also when the tile cannot be fetched or decoded: showing a figure we
 * could not read would be worse than showing none.
 * Keeps the last few decoded tiles, so a hovering pointer does not decode on every move.
 */
export function createPointReader(deps: Pick<SlopeTileDeps, 'getTile' | 'decodeImage'>) {
  const cache = new Map<string, Promise<{ elevation: Float32Array; size: number } | undefined>>()

  // The fetch is shared by every read of a tile, so it never takes one read's abort signal:
  // aborting a hover that moved on must not turn the next read of the same tile into no data.
  const load = (tile: TileId) => {
    const key = `${tile.z}/${tile.x}/${tile.y}`
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      return hit
    }
    const pending = (async () => {
      const bytes = await deps.getTile(tile)
      if (!bytes) return undefined
      const { data, width } = await deps.decodeImage(bytes)
      return { elevation: decodeTerrariumTile(data), size: width }
    })()
    cache.set(key, pending)
    // Failures and aborts must not stay cached.
    pending.catch(() => cache.delete(key))
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string)
    return pending
  }

  return async function readPoint(
    lng: number,
    lat: number,
    zoom: number,
    signal?: AbortSignal,
  ): Promise<PointReading | undefined> {
    const at = lngLatToTilePixel(lng, lat, zoom)
    if (!at) return undefined
    try {
      const dem = await load(at.tile)
      if (!dem || signal?.aborted) return undefined
      // Same cell size as the slope layer, which uses the tile centre, so both agree on a class.
      const cell = metersPerPixel(tileCentreLatitude(at.tile.z, at.tile.y), zoom)
      return readPixel(dem.elevation, dem.size, dem.size, at.px, at.py, cell)
    } catch {
      return undefined
    }
  }
}
