/**
 * The terrain filter from far out, under z13 (#331). The coarse relief is smoother than the ground,
 * so limits of 30 degrees and more come from the steepest class under each pixel, as the slope
 * archives hold it. Aspect, elevation and the limits under 30, which the classes do not have, come
 * from the relief of the tile's own zoom.
 */
import { type FilterMatch, matchTerrain, type TerrainFilter } from './filter'

/** The classes by their index in the archives: 0 is ground under 30 degrees. */
const FLOORS = [0, 30, 35, 40, 45] as const

export interface FarLimits {
  /** The least class index that matches. */
  classMin: number
  /** The class index from which nothing matches: 5 lets every class through. */
  classMax: number
  /** The filter left for the coarse relief to answer. */
  coarse: TerrainFilter
}

export function farLimits(filter: TerrainFilter): FarLimits {
  const { slopeMin, slopeMax } = filter
  const classOf = (degrees: number) => FLOORS.findLastIndex((floor) => floor <= degrees)
  // A limit between the classes or past them, as 50, keeps its class as a guard.
  const exact = (degrees: number) => FLOORS.some((floor) => floor === degrees)
  return {
    classMin: slopeMin === undefined ? 0 : classOf(slopeMin),
    // Under 30 degrees as a maximum: no pixel with ground of 30 or more, whatever the relief says.
    classMax: slopeMax === undefined ? FLOORS.length : Math.max(1, classOf(slopeMax)),
    coarse: {
      ...filter,
      slopeMin:
        slopeMin === undefined || (slopeMin >= 30 && exact(slopeMin)) ? undefined : slopeMin,
      slopeMax: slopeMax === undefined || slopeMax >= 30 ? undefined : slopeMax,
    },
  }
}

/**
 * Whether one far pixel passes: `elevation`, `slope` and `aspect` of the relief of its own zoom,
 * `steepest` the class index of the steepest ground under it.
 */
export function matchFar(
  filter: TerrainFilter,
  elevation: number,
  slope: number,
  aspect: number,
  steepest: number,
): FilterMatch {
  const { classMin, classMax, coarse } = farLimits(filter)
  const match = matchTerrain(coarse, elevation, slope, aspect)
  if (match !== 'match') return match
  return steepest >= classMin && steepest < classMax ? 'match' : 'no-match'
}
