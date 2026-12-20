import { formatSlope, type PointReading } from './point.ts'

/** A shift smaller than this is terrain rounding, not a different place. */
const MOVED_METRES = 5
const METRES_PER_DEGREE = 111_320

interface LngLat {
  lng: number
  lat: number
}

/** True when two points are more than a few metres apart (equirectangular, fine at this scale). */
export function pointMoved(a: LngLat, b: LngLat): boolean {
  const dy = (b.lat - a.lat) * METRES_PER_DEGREE
  const dx = (b.lng - a.lng) * METRES_PER_DEGREE * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180))
  return Math.hypot(dx, dy) > MOVED_METRES
}

const elevation = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })

/** The sentence a screen reader hears when a point is pinned. */
export function readoutAnnouncement(reading: PointReading | undefined): string {
  if (!reading) return 'No data for this point.'
  return `Elevation ${elevation.format(reading.elevation)} m. Slope ${formatSlope(reading.slope)}°.`
}
