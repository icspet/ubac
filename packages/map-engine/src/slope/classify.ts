import { risc } from '@ubac/design-tokens'

export type SlopeClass = 30 | 35 | 40 | 45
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
