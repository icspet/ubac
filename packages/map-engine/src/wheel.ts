/**
 * The zoom of a mouse wheel as one movement. MapLibre eases each notch on its own and stops between
 * two of them, which is seen as steps. Here the notches add up, and what is left of them goes to
 * the map a little each frame, as a trackpad's scroll would: it slows down only at the end.
 */

/** How fast the rest is given: this share of it is left after each `WHEEL_FADE_MS`. */
const LEFT = 1 / Math.E
export const WHEEL_FADE_MS = 120
/** Of a notch: four of them are one zoom level. With MapLibre's own easing they were six and a half. */
export const WHEEL_SHARE = 0.35
/** Less than this, in wheel pixels, is no zoom to the eye. */
const DONE = 0.2

/** What to give the map this frame, and what is left for the next ones. */
export function wheelStep(rest: number, elapsedMs: number): { give: number; rest: number } {
  const left = rest * LEFT ** (Math.max(0, elapsedMs) / WHEEL_FADE_MS)
  return Math.abs(left) < DONE ? { give: rest, rest: 0 } : { give: rest - left, rest: left }
}

/** A wheel with notches turns by whole ones, 120 each; a trackpad gives any number. */
export const isNotch = (wheelDeltaY: number | undefined, ctrlKey: boolean) =>
  !ctrlKey && wheelDeltaY !== undefined && wheelDeltaY !== 0 && wheelDeltaY % 120 === 0
