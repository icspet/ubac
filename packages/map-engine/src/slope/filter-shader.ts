/**
 * What the terrain filter asks of its shaders (`filter-glsl.ts`): the mark, and the uniforms.
 */
import { blau } from '@ubac/design-tokens'
import { ASPECTS } from '../bulletin/read'
import type { TerrainFilter } from './filter'
import { farLimits } from './filter-far'
import { ASPECT_MIN_SLOPE } from './slope'

/**
 * What marks matching ground (#264): a soft blue with a darker edge. `size` is the side of a painted
 * z13 tile (finer tiles are `FINE_SIZE`) and `width` the edge's, both in painted pixels.
 */
export const MARK = {
  size: 1024,
  fill: { colour: blau[600], alpha: 0.38 },
  edge: { colour: blau[900], alpha: 0.95, width: 1 },
} as const

/** The side of a painted tile finer than z13: that of a slope tile, so that their pixels agree. */
export const FINE_SIZE = 512

/** No limit: below or above anything a tile can hold. */
const NONE = -1

export interface FilterUniforms {
  /**
   * The slope limits and the gentlest slope with an aspect. At z13, squared gradients in the units
   * of the Horn sums of raw elevations; between the pixels, degrees. -1: no limit.
   */
  slopeMin: number
  slopeMax: number
  aspectSteep: number
  /** The squared gradient under which there is no aspect. */
  aspectMin2: number
  /** The Horn sum of raw elevations for a gradient of 1. */
  run: number
  /** One bit per aspect, in the order of `ASPECTS`. 0: every aspect. */
  sectors: number
  /** Raw Terrarium values. -1: no limit. */
  elevationMin: number
  elevationMax: number
  /**
   * 1: a pixel whose window reaches a side that is not in memory does not match. The side repeats
   * the edge pixel, which halves the slope along it, so under a slope maximum steep ground there
   * would pass for gentler ground.
   */
  wholeWindow: 0 | 1
  /** The class indices of `FarLimits`, asked only of a tile painted with its classes. */
  classMin: number
  classMax: number
}

const rawElevation = (metres: number | undefined) =>
  metres === undefined ? NONE : (metres + 32768) * 256

/**
 * `cellSize` is metres per pixel of the elevation tile. `between` is for a tile finer than z13,
 * painted between its pixels, and `far` for one under z13, painted with its classes: the only slope
 * limit then left to its own elevation is a minimum under 30.
 */
export function filterUniforms(
  filter: TerrainFilter,
  cellSize: number,
  between = false,
  far = false,
): FilterUniforms {
  const { classMin, classMax, gentleMin } = farLimits(filter)
  const { slopeMin, slopeMax } = far ? { slopeMin: gentleMin, slopeMax: undefined } : filter
  const run = 8 * cellSize * 256
  const gradient2 = (degrees: number) => (Math.tan((degrees * Math.PI) / 180) * run) ** 2
  const limit = (degrees: number | undefined) =>
    degrees === undefined ? NONE : between ? degrees : gradient2(degrees)
  return {
    slopeMin: limit(slopeMin),
    slopeMax: limit(slopeMax),
    aspectSteep: limit(ASPECT_MIN_SLOPE),
    aspectMin2: gradient2(ASPECT_MIN_SLOPE),
    run,
    sectors: filter.sectors.reduce((bits, a) => bits | (1 << ASPECTS.indexOf(a)), 0),
    elevationMin: rawElevation(filter.elevationMin),
    elevationMax: rawElevation(filter.elevationMax),
    wholeWindow: slopeMax === undefined ? 0 : 1,
    classMin,
    classMax,
  }
}
