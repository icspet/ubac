/** Where the sun is in the sky, from a moment and a place. Low-precision formulas of the Astronomical Almanac. */

const RAD = Math.PI / 180
const DAY_MS = 86_400_000
/** 2000-01-01 12:00 UTC, which the formulas count days from. */
const J2000_MS = Date.UTC(2000, 0, 1, 12)

export interface SunPosition {
  /** Degrees over the horizon as seen, with the bending of the air. Negative when it is down. */
  altitude: number
  /** Degrees over the horizon without the air, as astronomical tables give it. */
  airless: number
  /** Degrees clockwise from north. */
  azimuth: number
}

/** Degrees the air lifts the sun by (Saemundsson). Only holds near the horizon and above it. */
const refraction = (airless: number) =>
  airless < -1 ? 0 : 1.02 / 60 / Math.tan((airless + 10.3 / (airless + 5.11)) * RAD)

export function sunPosition(at: Date, lng: number, lat: number): SunPosition {
  const days = (at.getTime() - J2000_MS) / DAY_MS
  const anomaly = (357.528 + 0.9856003 * days) * RAD
  const longitude =
    (280.46 + 0.9856474 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const tilt = (23.439 - 0.0000004 * days) * RAD
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude))
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude))
  const sidereal = (280.46062 + 360.98564737 * days + lng) * RAD
  const hour = sidereal - ascension
  const phi = lat * RAD
  const airless =
    Math.asin(
      Math.sin(phi) * Math.sin(declination) +
        Math.cos(phi) * Math.cos(declination) * Math.cos(hour),
    ) / RAD
  const azimuth =
    Math.atan2(
      -Math.sin(hour),
      Math.tan(declination) * Math.cos(phi) - Math.sin(phi) * Math.cos(hour),
    ) / RAD
  return { altitude: airless + refraction(airless), airless, azimuth: (azimuth + 360) % 360 }
}
