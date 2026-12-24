import type { TrackLines, TrackPosition } from './track-layer'

/** Mean radius of the Earth, in metres. */
const RADIUS = 6_371_008.8
const RAD = Math.PI / 180

/** Metres on the ground between two points (haversine). */
export function metresBetween(a: TrackPosition, b: TrackPosition): number {
  const dLat = ((b[1] - a[1]) * RAD) / 2
  const dLng = ((b[0] - a[0]) * RAD) / 2
  const h = Math.sin(dLat) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng) ** 2
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The point `t` (0 to 1) of the way from `a` to `b`, with its elevation when both have one. */
export function between(a: TrackPosition, b: TrackPosition, t: number): TrackPosition {
  const lng = a[0] + (b[0] - a[0]) * t
  const lat = a[1] + (b[1] - a[1]) * t
  return a[2] === undefined || b[2] === undefined
    ? [lng, lat]
    : [lng, lat, a[2] + (b[2] - a[2]) * t]
}

/** Whether the line brings elevations of its own, or they are to be read from the terrain. */
export const hasElevation = (lines: TrackLines): boolean =>
  lines.some((line) => line.some((p) => p[2] !== undefined))

/** Metres along every segment. The jumps between segments add nothing. */
export function lineLength(lines: TrackLines): number {
  let total = 0
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      total += metresBetween(line[i - 1] as TrackPosition, line[i] as TrackPosition)
    }
  }
  return total
}
