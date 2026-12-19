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
