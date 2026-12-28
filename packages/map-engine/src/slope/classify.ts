import { risc } from '@ubac/design-tokens'

/** The slope each class starts at, in degrees, gentlest first: 45° and over is the steepest. */
export const CLASS_FLOORS = [30, 35, 40, 45] as const
export type SlopeClass = (typeof CLASS_FLOORS)[number]
export type Rgba = readonly [number, number, number, number]

const TRANSPARENT: Rgba = [0, 0, 0, 0]

const rgba = (hex: string): Rgba => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Slope colour must be #RRGGBB, got ${hex}`)
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
    255,
  ]
}

const COLORS: Record<SlopeClass, Rgba> = {
  30: rgba(risc[30]),
  35: rgba(risc[35]),
  40: rgba(risc[40]),
  45: rgba(risc[45]),
}

/** Lower bound of the class, inclusive: 30.0 is class 30, 45.0 is class 45. Below 30 or NaN: null. */
export function slopeClass(degrees: number): SlopeClass | null {
  if (degrees >= 45) return 45
  if (degrees >= 40) return 40
  if (degrees >= 35) return 35
  if (degrees >= 30) return 30
  return null
}

/** RGBA for a slope in degrees. Unpainted terrain is fully transparent. Layer opacity is set on the raster layer. */
export function slopeColor(degrees: number): Rgba {
  const cls = slopeClass(degrees)
  return cls === null ? TRANSPARENT : COLORS[cls]
}

/**
 * How far the colour of a class goes towards the next one's before the jump at the threshold. Low
 * enough for the jump to be clearly the larger of the two, with colour blindness too.
 */
export const GRADE = 0.35

/** The colours of the two ends of each class. 45° and over has only one. */
export function gradeEnds(colours: Record<SlopeClass, string> = risc) {
  const [a, b, c, d] = [colours[30], colours[35], colours[40], colours[45]].map(rgba) as [
    Rgba,
    Rgba,
    Rgba,
    Rgba,
  ]
  const towards = (from: Rgba, to: Rgba): Rgba => {
    const mix = (i: 0 | 1 | 2) => Math.round(from[i] + (to[i] - from[i]) * GRADE)
    return [mix(0), mix(1), mix(2), 255]
  }
  return {
    30: [a, towards(a, b)],
    35: [b, towards(b, c)],
    40: [c, towards(c, d)],
    45: [d, d],
  } as const
}

const DEFAULT_ENDS = gradeEnds()

/** The colour of a slope: gradual inside its class, with a jump at 30, 35, 40 and 45°. */
export function gradedColour(degrees: number, ends = DEFAULT_ENDS): Rgba {
  const cls = slopeClass(degrees)
  if (cls === null) return TRANSPARENT
  const [from, to] = ends[cls]
  const t = cls === 45 ? 0 : (degrees - cls) / 5
  const mix = (i: 0 | 1 | 2) => Math.round(from[i] + (to[i] - from[i]) * t)
  return [mix(0), mix(1), mix(2), 255]
}
