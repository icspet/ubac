import type { TrackPoint } from './parse-gpx'

/** Gentler than this, the line has no face to look at. */
const MIN_GRADE = 0.1
const METRES_PER_DEGREE = 111_320

/**
 * The elevation of a point when some ground has it. A device without a fix writes values like
 * -9999, and a file can hold anything.
 */
export function groundElevation(ele: number | undefined): number | undefined {
  return ele !== undefined && ele > -500 && ele < 9000 ? ele : undefined
}

/**
 * Which way the ground under a line rises, in compass degrees from 0 to 360: up the plane that
 * fits the elevations of its points best. Null without elevations or on ground close to flat.
 */
export function uphillBearing(segments: TrackPoint[][]): number | null {
  let [n, lng0, lat0, ele0] = [0, 0, 0, 0]
  for (const segment of segments) {
    for (const { lng, lat, ele: raw } of segment) {
      const ele = groundElevation(raw)
      if (ele === undefined) continue
      n++
      lng0 += lng
      lat0 += lat
      ele0 += ele
    }
  }
  if (n < 2) return null
  lng0 /= n
  lat0 /= n
  ele0 /= n
  const kx = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180)
  let [xx, xy, yy, xe, ye] = [0, 0, 0, 0, 0]
  for (const segment of segments) {
    for (const { lng, lat, ele: raw } of segment) {
      const ele = groundElevation(raw)
      if (ele === undefined) continue
      const x = (lng - lng0) * kx
      const y = (lat - lat0) * METRES_PER_DEGREE
      const e = ele - ele0
      xx += x * x
      xy += x * y
      yy += y * y
      xe += x * e
      ye += y * e
    }
  }
  // A straight line fixes the slope along it only. A small ridge picks that one solution.
  const ridge = 1e-6 * (xx + yy)
  const det = (xx + ridge) * (yy + ridge) - xy * xy
  if (!(det > 0)) return null
  const east = (xe * (yy + ridge) - ye * xy) / det
  const north = (ye * (xx + ridge) - xe * xy) / det
  if (!(Math.hypot(east, north) >= MIN_GRADE)) return null
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360
}
