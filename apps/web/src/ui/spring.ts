/**
 * A damped spring for the view switcher highlight, in pixels and seconds with unit mass.
 * Stiffness and damping come from the Segmented control study on designbookmark.com, so the
 * highlight lands with one small overshoot (damping ratio about 0.58).
 */
export const VIEW_SWITCH_SPRING = { stiffness: 300, damping: 20 } as const

export interface Spring {
  x: number
  v: number
  target: number
}

/** A frame longer than this (a stalled tab, a busy main thread) counts as this long. */
const MAX_FRAME = 1 / 30
/** Sub-steps per frame keep the explicit integration stable at the stiffness above. */
const SUBSTEPS = 4
/** Closer than this and slower than that, the highlight is on its label. */
const REST_DISTANCE = 0.05
const REST_SPEED = 0.5

export function atRest(s: Spring): boolean {
  return Math.abs(s.x - s.target) < REST_DISTANCE && Math.abs(s.v) < REST_SPEED
}

/** Advances one animation frame of `dt` seconds. Snaps onto the target once at rest. */
export function advance(s: Spring, dt: number): Spring {
  const { stiffness: k, damping: c } = VIEW_SWITCH_SPRING
  const h = Math.min(dt, MAX_FRAME) / SUBSTEPS
  let { x, v } = s
  for (let i = 0; i < SUBSTEPS; i++) {
    v += (-k * (x - s.target) - c * v) * h
    x += v * h
  }
  const next = { x, v, target: s.target }
  return atRest(next) ? { x: s.target, v: 0, target: s.target } : next
}

/** Points the spring somewhere new without losing where it is or how fast it moves. */
export function retarget(s: Spring, target: number): Spring {
  return { ...s, target }
}

/** Speed in px/s squashes the highlight: up to 22 % wider and half that shorter. */
export function squash(v: number): { x: number; y: number } {
  const s = Math.min(Math.abs(v) / 1400, 0.22)
  return { x: 1 + s, y: 1 - s / 2 }
}
