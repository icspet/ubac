import { TILE_SIZE } from './camera'
import { EARTH_CIRCUMFERENCE_M } from './slope/slope'

const STEPS = [5, 3, 2, 1]

/** Metres on the ground under one pixel in the middle of the map. */
export function metresPerPixel(zoom: number, lat: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (TILE_SIZE * 2 ** zoom)
}

export interface MapScale {
  /** What the whole bar measures. */
  metres: number
  /** The bar on the screen: it grows with every bit of zoom until a shorter distance fits. */
  width: number
  unit: 'm' | 'km'
  /** The figures at the middle and at the end of the bar. */
  half: string
  full: string
}

/** The longest round distance whose bar is no wider than `maxWidth` pixels, and more than half. */
export function mapScale(zoom: number, lat: number, maxWidth: number): MapScale {
  const perPixel = metresPerPixel(zoom, lat)
  const room = perPixel * maxWidth
  const power = 10 ** Math.floor(Math.log10(room))
  const metres = (STEPS.find((step) => step * power <= room) ?? 1) * power
  const unit = metres < 1000 ? 'm' : 'km'
  const value = unit === 'm' ? metres : metres / 1000
  return {
    metres,
    width: metres / perPixel,
    unit,
    half: String(value / 2),
    full: String(value),
  }
}
