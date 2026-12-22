/**
 * The tiles a flight is going to need, so that they can be read while it flies. MapLibre tells the
 * tiles of the camera it has, not of another one, so this works them out on flat ground: a tile
 * more or less costs a few KB, or a short wait at the end.
 */
import { SLOPE_BASE_ZOOM } from '../slope/class-source'
import { RELIEF_MAX_ZOOM } from '../slope/dem-source'
import { SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from '../slope/zooms'
import type { Destination } from './reveal'

/** MapLibre's default vertical field of view. */
const FIELD_OF_VIEW = (36.87 * Math.PI) / 180
/** Ground farther than this many times the distance to the centre is drawn from coarser tiles. */
const FAR = 2
const STEPS = 12
/**
 * Only the tiles nearest the centre are read ahead: on a slow connection, asking for the whole view
 * at once held the map's own requests back and the colours came seconds later.
 */
export const READ_AHEAD = 8

export interface Size {
  width: number
  height: number
}

/** Tiles of zoom `z` under a `size` screen at `camera`, without the far ground of a tilted view. */
export function destinationTiles(camera: Destination, size: Size, z: number) {
  const { center, zoom, pitch, bearing } = camera
  const world = 512 * 2 ** zoom
  const [p, b] = [(pitch * Math.PI) / 180, (bearing * Math.PI) / 180]
  const distance = size.height / 2 / Math.tan(FIELD_OF_VIEW / 2)
  const depth = distance * Math.cos(p)
  // The highest screen row that is not too far.
  const top = p > 0 ? (depth * (1 - 1 / FAR)) / Math.sin(p) : Number.POSITIVE_INFINITY
  const lat = (center[1] * Math.PI) / 180
  const cx = (center[0] + 180) / 360
  const cy = (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2
  const tiles = new Map<string, { z: number; x: number; y: number }>()
  const n = 2 ** z
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const u = (i / STEPS - 0.5) * size.width
      const v = Math.min(top, (j / STEPS - 0.5) * size.height)
      const t = depth / (depth - v * Math.sin(p))
      const right = t * u
      const ahead = t * (distance * Math.sin(p) + v * Math.cos(p)) - distance * Math.sin(p)
      const east = right * Math.cos(b) + ahead * Math.sin(b)
      const north = ahead * Math.cos(b) - right * Math.sin(b)
      const x = Math.floor((cx + east / world) * n)
      const y = Math.floor((cy - north / world) * n)
      if (x >= 0 && x < n && y >= 0 && y < n) tiles.set(`${x}/${y}`, { z, x, y })
    }
  }
  const middle = [cx * n - 0.5, cy * n - 0.5] as const
  const off = (t: { x: number; y: number }) => Math.hypot(t.x - middle[0], t.y - middle[1])
  return [...tiles.values()].sort((a, b) => off(a) - off(b))
}

/**
 * The protocol URLs of the colours of a view at its destination. `demTileSize` is the tile size of
 * the source the elevation colours are read from.
 */
export function prefetchUrls(
  view: 'slope' | 'elevation',
  camera: Destination,
  size: Size,
  demTileSize = 512,
): string[] {
  const urls = (scheme: string, z: number) =>
    destinationTiles(camera, size, z)
      .slice(0, READ_AHEAD)
      .map((t) => `${scheme}://${t.z}/${t.x}/${t.y}`)
  if (view === 'slope') {
    if (camera.zoom < SLOPE_MIN_ZOOM) return []
    // A raster source rounds the zoom.
    const z = Math.min(SLOPE_BASE_ZOOM, Math.max(SLOPE_PYRAMID_ZOOM, Math.round(camera.zoom)))
    return urls('ubac-slope', z)
  }
  // A DEM source floors it.
  const z = Math.min(RELIEF_MAX_ZOOM, Math.floor(camera.zoom + Math.log2(512 / demTileSize)))
  return urls('ubac-relief', z)
}
