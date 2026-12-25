/** The grid the paths are read in: the units of the z14 tiles, counted across the whole world. */
import { tilePosition } from '../coverage'
import type { TrackPosition } from '../track/track-layer'

/** The paths are read from the finest tiles of the basemap. */
export const PATHS_ZOOM = 14
/** Units across a tile of the grid. A tile with another extent is scaled to it. */
export const TILE_UNITS = 4096
const WORLD_UNITS = 2 ** PATHS_ZOOM * TILE_UNITS

export function toUnits([lng, lat]: TrackPosition): [number, number] {
  const { x, y, fx, fy } = tilePosition(lng, lat, PATHS_ZOOM)
  return [(x + fx) * TILE_UNITS, (y + fy) * TILE_UNITS]
}

export function lngLatOf([x, y]: [number, number]): [number, number] {
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD_UNITS)))
  return [(x / WORLD_UNITS) * 360 - 180, (lat * 180) / Math.PI]
}
