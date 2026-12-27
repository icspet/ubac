/**
 * The terrain filter from far out, under z13 (#331). The coarse relief is smoother than the ground,
 * so limits of 30 degrees and more come from the steepest class under each pixel, as the slope
 * archives hold it. Aspect, elevation and a minimum under 30, which the classes do not have, come
 * from the relief of the tile's own zoom. A maximum under 30 is not painted from far out: nothing
 * here can tell which pixels hold ground past it (`filterMinZoom`).
 */
import { type FilterMatch, matchTerrain, type TerrainFilter } from './filter'

/** The classes by their index in the archives: 0 is ground under 30 degrees. */
const FLOORS = [0, 30, 35, 40, 45] as const

export interface FarLimits {
  /** The least class index that matches. */
  classMin: number
  /** The class index from which nothing matches: 5 lets every class through. */
  classMax: number
  /** A minimum under 30, asked of the coarse slope where the class is 0. */
  gentleMin: number | undefined
}

export function farLimits({ slopeMin, slopeMax }: TerrainFilter): FarLimits {
  const classOf = (degrees: number) => FLOORS.findLastIndex((floor) => floor <= degrees)
  return {
    // 50, which the classes do not have, keeps the whole 45 class: steep ground is not left out.
    classMin: slopeMin === undefined ? 0 : classOf(slopeMin),
    classMax: slopeMax === undefined ? FLOORS.length : classOf(slopeMax),
    gentleMin: slopeMin !== undefined && slopeMin < 30 ? slopeMin : undefined,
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
  const { classMin, classMax, gentleMin } = farLimits(filter)
  // Ground of any class is steeper than a minimum under 30, however smooth the relief is.
  const slopeMin = steepest > 0 ? undefined : gentleMin
  const coarse = { ...filter, slopeMin, slopeMax: undefined }
  const match = matchTerrain(coarse, elevation, slope, aspect)
  if (match !== 'match') return match
  return steepest >= classMin && steepest < classMax ? 'match' : 'no-match'
}
