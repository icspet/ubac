import { formatSlope, type PointAnswer, type PointReading } from './point'

/** A shift smaller than this is terrain rounding, not a different place. */
const MOVED_METRES = 5
const METRES_PER_DEGREE = 111_320

export const TERRAIN_FAILED = 'The terrain here could not be read'
export const TERRAIN_PARTLY_FAILED = 'Part of the terrain here could not be read'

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

/** "3230 m": whole metres with no thousands separator, as the peak labels write it (FR-002). */
export function formatReadingElevation(metres: number): string {
  return `${Math.round(metres)} m`
}

/** The sentence a screen reader hears when a point is pinned. */
export function readoutAnnouncement(
  reading: Pick<PointReading, 'elevation' | 'slope'> | Exclude<PointAnswer, PointReading>,
): string {
  if (!reading) return 'No data for this point.'
  if (reading === 'failed') return `${TERRAIN_FAILED}.`
  const elevation = `Elevation ${formatReadingElevation(reading.elevation)}.`
  if (reading.slope === null) return `${elevation} Slope unknown. ${TERRAIN_PARTLY_FAILED}.`
  return `${elevation} Slope ${formatSlope(reading.slope)}°.`
}
