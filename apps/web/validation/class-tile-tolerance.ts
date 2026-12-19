/**
 * SC-002 on class tiles. A class tile holds a class, not degrees, so the 3 degree tolerance of
 * SC-002 is applied to the class: a point passes when the reference slope lies inside the tile's
 * class interval widened by 3 degrees on both sides. Class 0 is under 30 degrees and class 4 is
 * 45 and over. A point whose reference slope is inside the interval itself is an exact match.
 */
export const TOLERANCE_DEGREES = 3

/** Lower and upper bound of each class index, in degrees. The last upper bound is the vertical. */
export const CLASS_BOUNDS: readonly (readonly [number, number])[] = [
  [0, 30],
  [30, 35],
  [35, 40],
  [40, 45],
  [45, 90],
]

export const CLASS_NAMES = ['<30', '30-35', '35-40', '40-45', '>=45'] as const

/** Index of the class a slope in degrees belongs to. */
export function classOf(degrees: number): number {
  const index = CLASS_BOUNDS.findIndex(([, upper]) => degrees < upper)
  return index === -1 ? CLASS_BOUNDS.length - 1 : index
}

/** Degrees between a slope and the interval of a class: 0 inside it. */
export function distanceToClass(degrees: number, classIndex: number): number {
  const bounds = CLASS_BOUNDS[classIndex]
  if (!bounds) throw new Error(`Class index ${classIndex} is not 0 to 4`)
  const [lower, upper] = bounds
  if (degrees < lower) return lower - degrees
  if (degrees >= upper) return degrees - upper
  return 0
}

export const withinTolerance = (degrees: number, classIndex: number) =>
  distanceToClass(degrees, classIndex) < TOLERANCE_DEGREES
