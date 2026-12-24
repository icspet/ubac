import type { Extent, ResultType, SearchResult } from './geocode/types'

/**
 * The map cannot zoom out past z5: the globe stays out of view, but all of the Pyrenees or the
 * Alps still fit.
 */
export const MAP_MIN_ZOOM = 5

/**
 * Rewrites a `#zoom/lat/lng[/bearing/pitch]` deep link whose zoom is below `minZoom` so it
 * opens at `minZoom`. MapLibre discards such a hash and opens the default view instead.
 * Returns the new hash, or null when there is nothing to change.
 *
 * Only the zoom is clamped: a link that also has a pitch above the map's maxPitch (80) or a
 * bearing outside ±180 still fails MapLibre's check and opens the default view. It reads the
 * unnamed hash format (`hash: true`); a named one (`hash: 'map'`, `#map=...`) is left alone.
 */
export function clampHashZoom(hash: string, minZoom: number = MAP_MIN_ZOOM): string | null {
  const body = hash.replace(/^#/, '')
  const end = body.indexOf('&')
  const view = end === -1 ? body : body.slice(0, end)
  const parts = view.split('/')
  if (parts.length < 3 || parts.some((p) => p === '' || Number.isNaN(Number(p)))) return null
  if (Number(parts[0]) >= minZoom) return null
  parts[0] = String(minZoom)
  return `#${parts.join('/')}${end === -1 ? '' : body.slice(end)}`
}

/** Named starting views. Europe-wide by default; showcase zones come later. */
export const views = {
  europe: { center: [9.5, 46.2] as [number, number], zoom: 5.2, pitch: 0, bearing: 0 },
  pirineus: { center: [1.55, 42.62] as [number, number], zoom: 11.6, pitch: 62, bearing: -18 },
  chamonix: { center: [6.87, 45.88] as [number, number], zoom: 11.8, pitch: 64, bearing: 160 },
} as const

export type ViewName = keyof typeof views

export const TILE_SIZE = 512
export const FLIGHT_MS = 2400

export interface CameraTarget {
  center: [number, number]
  zoom: number
  pitch: number
  /** 2400 for a flight, 0 for a jump. The bearing is left out so the map keeps its own. */
  duration: number
}

export const mercatorY = (lat: number) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}

/** The zoom at which an extent fills the screen, less `padding` pixels on each side. */
function fitZoom(extent: Extent, size: { width: number; height: number }, padding: number): number {
  const [west, south, east, north] = extent
  const dx = Math.max(1e-9, (east - west) / 360)
  const dy = Math.max(1e-9, mercatorY(south) - mercatorY(north))
  const w = Math.max(1, size.width - 2 * padding)
  const h = Math.max(1, size.height - 2 * padding)
  return Math.log2(Math.min(w / (TILE_SIZE * dx), h / (TILE_SIZE * dy)))
}

/** What the camera does for each type (FR-016). `fit` types use the extent when there is one. */
const RULES: Record<ResultType, { zoom: number; pitch: number; fit?: { max: number } }> = {
  Peak: { zoom: 13, pitch: 60 },
  'Ski area': { zoom: 13, pitch: 55, fit: { max: 14 } },
  Village: { zoom: 13, pitch: 50 },
  Town: { zoom: 12, pitch: 45 },
  Hut: { zoom: 14, pitch: 55 },
  Pass: { zoom: 13.5, pitch: 55 },
  Glacier: { zoom: 12, pitch: 55, fit: { max: 14 } },
  Valley: { zoom: 12, pitch: 55, fit: { max: 14 } },
  Place: { zoom: 12, pitch: 50, fit: { max: 14 } },
}

/**
 * Where to put the camera for a search result: zoom and pitch by type, the extent fitted (with a
 * cap) for areas, a 2.4 s flight or, under reduced motion, a jump.
 */
export function cameraForResult(
  result: SearchResult,
  size: { width: number; height: number },
  reducedMotion: boolean,
): CameraTarget {
  const rule = RULES[result.type]
  const duration = reducedMotion ? 0 : FLIGHT_MS
  const { extent } = result
  if (rule.fit && extent) {
    const zoom = fitZoom(extent, size, 48)
    return {
      center: [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2],
      zoom: Math.min(rule.fit.max, Math.max(MAP_MIN_ZOOM, zoom)),
      pitch: rule.pitch,
      duration,
    }
  }
  return { center: result.point, zoom: rule.zoom, pitch: rule.pitch, duration }
}

/** How long a small turn or tilt of the camera takes, from a button. */
export const TURN_MS = 250
/** The tilt of the 3D button. */
export const TILT_PITCH = 60
/** The most the camera can tilt. */
export const MAP_MAX_PITCH = 80
/** MapLibre's own limit, when none is set. */
const MAX_ZOOM = 22

/** Whether the map reads as 3D. A pitch below this is rounding, not a tilt. */
export function isTilted(pitch: number): boolean {
  return pitch > 0.5
}

/** Degrees to rotate the compass needle for a map bearing, so its tip keeps pointing at north. */
export function compassRotation(bearing: number): number {
  return bearing === 0 ? 0 : -bearing
}

/** The compass bearing as a whole number from 0 to 359. */
function compassDegrees(bearing: number): number {
  return ((Math.round(bearing) % 360) + 360) % 360
}

/** Accessible name of the compass button. */
export function compassLabel(bearing: number): string {
  return `Reset bearing to north, bearing ${compassDegrees(bearing)}°`
}

export interface CameraState {
  lng: number
  lat: number
  zoom: number
  pitch: number
  bearing: number
}

/** Smaller differences than these are rounding, not a move by the user. */
const SAME_PIXELS = 4
const SAME_ZOOM = 0.02
const SAME_DEGREES = 0.5

/** Whether two cameras show the same view, give or take a few pixels. */
export function sameCamera(a: CameraState, b: CameraState): boolean {
  const reach = (360 / (TILE_SIZE * 2 ** a.zoom)) * SAME_PIXELS
  const turn = Math.abs(((((b.bearing - a.bearing) % 360) + 540) % 360) - 180)
  return (
    Math.abs(a.lng - b.lng) <= reach &&
    Math.abs(a.lat - b.lat) <= reach &&
    Math.abs(a.zoom - b.zoom) <= SAME_ZOOM &&
    Math.abs(a.pitch - b.pitch) <= SAME_DEGREES &&
    turn <= SAME_DEGREES
  )
}

/** A camera as the address says it: `#zoom/lat/lng/bearing/pitch`. */
export function formatCamera({ zoom, lat, lng, bearing, pitch }: CameraState): string {
  const to = (value: number, places: number) => Number(value.toFixed(places))
  return `#${[to(zoom, 2), to(lat, 5), to(lng, 5), to(bearing, 1), to(pitch, 1)].join('/')}`
}

/**
 * Reads such a text, with the limits of a link: a zoom below the minimum is raised, and anything
 * else out of range means there is no camera in it.
 */
export function parseCamera(text: string): CameraState | null {
  const hash = clampHashZoom(text) ?? text
  if (!/^#[^/]+(\/[^/]+){2,4}$/.test(hash)) return null
  const parts = hash
    .slice(1)
    .split('/')
    .map((part) => (part.trim() === '' ? Number.NaN : Number(part)))
  if (!parts.every(Number.isFinite)) return null
  const [zoom = 0, lat = 0, lng = 0, bearing = 0, pitch = 0] = parts
  if (zoom > MAX_ZOOM || Math.abs(lat) > 90 || Math.abs(bearing) > 180) return null
  if (pitch < 0 || pitch > MAP_MAX_PITCH) return null
  // A map panned round the world has a longitude past 180. One within it is left to the digit.
  const east = Math.abs(lng) <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180
  return { zoom, lat, lng: east, bearing, pitch }
}
