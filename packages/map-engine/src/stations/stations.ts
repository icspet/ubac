/** The snow measured at the stations (spec 020). */

export type StationSourceId = 'meteofrance' | 'meteocat'

export interface Station {
  /** Source and the station's own code: a station can change its name. */
  id: string
  source: StationSourceId
  name: string
  lat: number
  lon: number
  altitude: number | null
  depthCm: number
  /** When it was measured, in ms. */
  time: number
}

const HOUR = 3_600_000
/** From this age a reading is marked as old. */
export const OLD_HOURS = 24
/** Past this age a reading is not shown. */
export const SHOWN_HOURS = 48
/** A deeper reading is an error of the sensor. */
const MAX_DEPTH_CM = 1000
/** How far ahead of the clock of the device a reading is still taken. */
const AHEAD_MS = HOUR

export function ageOf(time: number, now: number): 'fresh' | 'old' | 'gone' {
  const age = now - time
  if (age > SHOWN_HOURS * HOUR) return 'gone'
  return age >= OLD_HOURS * HOUR ? 'old' : 'fresh'
}

export const currentStations = (stations: readonly Station[], now: number): Station[] =>
  stations.filter((station) => ageOf(station.time, now) !== 'gone')

export const hoursSince = (time: number, now: number): number =>
  Math.max(0, Math.floor((now - time) / HOUR))

/** A number as the sources write it, as text. NaN for an empty box. */
export const numberIn = (text: unknown): number =>
  typeof text === 'string' && text.trim() !== '' ? Number(text) : Number.NaN

/** Without the suffix of the French network, underscores and the altitude in brackets. */
export const cleanName = (name: string): string =>
  name
    .replace(/[\s_-]+NIVO\d*$/, '')
    .replace(/_/g, ' ')
    .replace(/\s*\([\d.\s]+m\)/, '')
    .trim()

/**
 * The last reading of each station that says a depth, a place and a time. A depth that cannot be
 * one counts as an empty box.
 */
export function latestByStation(readings: Iterable<Station>, now: number): Station[] {
  const latest = new Map<string, Station>()
  for (const reading of readings) {
    const { depthCm, lat, lon, time, id } = reading
    if (!(depthCm >= 0 && depthCm <= MAX_DEPTH_CM)) continue
    if (!(Number.isFinite(lat) && Number.isFinite(lon) && time <= now + AHEAD_MS)) continue
    const held = latest.get(id)
    if (!held || time > held.time) latest.set(id, reading)
  }
  return [...latest.values()].map((station) => ({ ...station, name: cleanName(station.name) }))
}

/** The point nearest to `at`, no further than `reach`. */
export function nearestStation<P extends { x: number; y: number }>(
  points: readonly P[],
  at: { x: number; y: number },
  reach: number,
): P | undefined {
  let found: P | undefined
  let best = reach
  for (const point of points) {
    const distance = Math.hypot(point.x - at.x, point.y - at.y)
    if (distance <= best) {
      best = distance
      found = point
    }
  }
  return found
}
