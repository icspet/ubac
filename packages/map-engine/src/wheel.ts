/**
 * The zoom of a mouse wheel as one movement. MapLibre eases each notch on its own and stops between
 * two of them, which is seen as steps. Here the notches add up, and what is left of them goes to
 * the map a little each frame, as a trackpad's scroll would: it slows down only at the end.
 */

/** How fast the rest is given: this share of it is left after each `WHEEL_FADE_MS`. */
const LEFT = 1 / Math.E
export const WHEEL_FADE_MS = 120
/** Pixels given to the map for a notch: four of them are one zoom level, and not six and a half. */
export const NOTCH_PIXELS = 35
/** A frame that took longer counts as this: the map zooms less for one big scroll than for its parts. */
const LONGEST_FRAME_MS = 40
/** Less than this, in wheel pixels, is no zoom to the eye. */
const DONE = 0.2

/** What to give the map this frame, and what is left for the next ones. */
export function wheelStep(rest: number, elapsedMs: number): { give: number; rest: number } {
  const left = rest * LEFT ** (Math.min(LONGEST_FRAME_MS, Math.max(0, elapsedMs)) / WHEEL_FADE_MS)
  return Math.abs(left) < DONE ? { give: rest, rest: 0 } : { give: rest - left, rest: left }
}

/** What the browser says of a turn: `wheelDeltaY` is 120 a notch, up is positive. */
export interface WheelTurn {
  wheelDeltaY?: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
}

/**
 * The notches a mouse wheel has turned, down is positive; 0 for a trackpad or a pinch. The pixels of
 * a notch depend on the system, so they are not used. In Chromium a trackpad's `wheelDeltaY` is three
 * times its pixels, which can fall on a multiple of 120 too.
 */
export function notchesOf({ wheelDeltaY = 0, deltaY, deltaMode, ctrlKey }: WheelTurn): number {
  const trackpad = deltaMode === 0 && wheelDeltaY === -3 * deltaY
  return ctrlKey || trackpad || wheelDeltaY % 120 !== 0 ? 0 : 0 - wheelDeltaY / 120
}
